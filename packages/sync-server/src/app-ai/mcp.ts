// GuapWise: the address an AI talks to (/mcp). Every call says who it is
// with its token; what it may see and do is looked up anew each time, so a
// change in Settings counts at once.
import { Readable } from 'node:stream';

import {
  AI_TOOLS,
  aiInstructions,
  aiToolsFor,
  checkToolArgs,
} from '@actual-app/core/shared/guapwise-ai';
import type { AiAccess } from '@actual-app/core/shared/guapwise-ai';
import {
  aiPromptsFor,
  fillPrompt,
} from '@actual-app/core/shared/guapwise-ai-prompts';
import { createMcpHandler, Server } from '@modelcontextprotocol/server';
import type { Request as ExpressRequest, Response } from 'express';

import { AiCallError, callBudgetTool, undoInBudget } from './budget-worker';
import { baseUrl, challenge } from './oauth';
import {
  addChange,
  findGrant,
  getAiSettings,
  getChange,
  isAiEnabled,
  listChanges,
  markUndone,
  unmarkUndone,
} from './store';
import type { AiGrant } from './store';

const MAX_REPLY = 140_000;

function getAccess({ fileId, permission }: AiGrant): AiAccess {
  return { permission, ...getAiSettings(fileId) };
}

function checkMayChange({ permission }: AiAccess) {
  if (permission !== 'change') {
    throw new AiCallError(
      'This connection can only look. The user can allow changes in GuapWise under Settings, Connect your AI.',
    );
  }
}

async function undoChange(
  grant: AiGrant,
  access: AiAccess,
  getAccessNow: () => AiAccess,
  id: string,
): Promise<object> {
  const change = getChange(id, grant.fileId);
  if (
    !change ||
    change.accounts.some(account => access.hiddenAccounts.includes(account))
  ) {
    throw new AiCallError('No such change. See list_changes.');
  }
  if (!markUndone(id, grant.fileId)) {
    throw new AiCallError('That change was undone already.');
  }
  try {
    const { kept } = await undoInBudget(grant, change.cells, getAccessNow);
    return {
      done: `Undone: ${change.summary}`,
      ...(kept > 0 ? { kept_because_edited_since: `${kept} value(s)` } : {}),
    };
  } catch (error) {
    unmarkUndone(id, grant.fileId);
    throw error;
  }
}

async function callTool(
  grant: AiGrant,
  accessToken: string,
  name: string,
  args: Record<string, unknown>,
): Promise<object> {
  const access = getAccess(grant);
  const tool = AI_TOOLS.find(each => each.name === name);
  if (!tool) throw new AiCallError(`There is no tool called ${name}.`);
  if (tool.isChange) checkMayChange(access);
  // Looked up again when a call that had to wait gets its turn
  const getAccessNow = () => {
    const current = isAiEnabled() ? findGrant(accessToken) : null;
    if (!current) throw new AiCallError('This connection was ended.');
    const now = getAccess(current);
    if (tool.isChange) checkMayChange(now);
    return now;
  };
  const problem = checkToolArgs(tool, args);
  if (problem) throw new AiCallError(problem);

  if (tool.name === 'list_changes') {
    const limit = typeof args.limit === 'number' ? args.limit : 20;
    return {
      changes: listChanges(grant.fileId, limit, access.hiddenAccounts).map(
        ({ id, summary, client, createdAt, undoneAt }) => ({
          id,
          what: summary,
          by: client,
          when: new Date(createdAt * 1000).toISOString(),
          ...(undoneAt ? { undone: true } : {}),
        }),
      ),
    };
  }
  if (tool.name === 'undo_change') {
    return undoChange(grant, access, getAccessNow, String(args.change_id));
  }
  const { result, change } = await callBudgetTool(
    grant,
    tool.name,
    args,
    getAccessNow,
    tool.isChange,
  );
  if (!change) return result;
  return change.cells.length > 0
    ? { ...result, change_id: addChange(grant, change) }
    : { ...result, note: 'Nothing had to change.' };
}

function makeServer(grant: AiGrant, accessToken: string): Server {
  const access = getAccess(grant);
  const server = new Server(
    { name: 'guapwise', title: 'GuapWise', version: '1.0.0' },
    {
      capabilities: { tools: {}, prompts: {} },
      instructions: aiInstructions(access),
    },
  );
  const prompts = aiPromptsFor(access.permission);
  server.setRequestHandler('prompts/list', () => ({
    prompts: prompts.map(({ name, title, description, arguments: args }) => ({
      name,
      title,
      description,
      arguments: args,
    })),
  }));
  server.setRequestHandler('prompts/get', ({ params }) => {
    const prompt = prompts.find(({ name }) => name === params.name);
    if (!prompt) throw new Error(`There is no prompt called ${params.name}.`);
    return {
      description: prompt.description,
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: fillPrompt(prompt, params.arguments ?? {}),
          },
        },
      ],
    };
  });
  server.setRequestHandler('tools/list', () => ({
    tools: aiToolsFor(access.permission).map(tool => ({
      name: tool.name,
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema,
      annotations: {
        title: tool.title,
        readOnlyHint: !tool.isChange,
        destructiveHint: tool.isOverwriting === true,
        openWorldHint: false,
      },
    })),
  }));
  server.setRequestHandler('tools/call', async ({ params }) => {
    let text: string;
    let isError = false;
    try {
      text = JSON.stringify(
        await callTool(grant, accessToken, params.name, params.arguments ?? {}),
      );
      if (text.length > MAX_REPLY) {
        isError = true;
        text = 'That is too much for one answer. Ask for less at a time.';
      }
    } catch (error) {
      isError = true;
      if (error instanceof AiCallError) {
        text = error.message;
      } else {
        console.log(
          `AI tool ${params.name} failed:`,
          error instanceof Error ? error.message : error,
        );
        text =
          'Something went wrong inside GuapWise. Nothing can be said about the budget from this; try again in a minute.';
      }
    }
    return { content: [{ type: 'text', text }], isError };
  });
  return server;
}

const handler = createMcpHandler(
  ({ authInfo }) => {
    const grant = authInfo && findGrant(authInfo.token);
    if (!grant) throw new Error('No connection');
    return makeServer(grant, authInfo.token);
  },
  {
    onerror: error => console.log('MCP:', error.message),
  },
);

export async function handleMcp(req: ExpressRequest, res: Response) {
  const [, token] =
    /^Bearer (\S+)$/i.exec(req.get('authorization') ?? '') ?? [];
  const grant = token ? findGrant(token) : null;
  if (!grant) {
    res
      .status(401)
      .set({
        'WWW-Authenticate': challenge(req, token ? 'invalid_token' : undefined),
        'Access-Control-Expose-Headers': 'WWW-Authenticate',
        'Cache-Control': 'no-store',
      })
      .json({ error: token ? 'invalid_token' : 'unauthorized' });
    return;
  }

  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (typeof value === 'string' && name !== 'content-length') {
      headers.set(name, value);
    }
  }
  const aborter = new AbortController();
  res.on('close', () => aborter.abort());
  const hasBody = req.method === 'POST';
  const answer = await handler.fetch(
    new Request(`${baseUrl(req)}/mcp`, {
      method: req.method,
      headers,
      signal: aborter.signal,
      ...(hasBody ? { body: JSON.stringify(req.body ?? null) } : {}),
    }),
    {
      authInfo: { token, clientId: grant.id, scopes: ['budget'] },
      ...(hasBody ? { parsedBody: req.body } : {}),
    },
  );
  res.status(answer.status);
  answer.headers.forEach((value, name) => res.setHeader(name, value));
  res.setHeader('Cache-Control', 'no-store');
  // Buffering proxies would hold back an event stream
  res.setHeader('X-Accel-Buffering', 'no');
  if (!answer.body) {
    res.end();
    return;
  }
  Readable.fromWeb(answer.body)
    .on('error', () => res.end())
    .pipe(res);
}
