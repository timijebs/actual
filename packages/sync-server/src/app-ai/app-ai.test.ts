import { createHash, randomBytes, randomUUID } from 'node:crypto';

import express from 'express';
import request from 'supertest';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { getAccountDb } from '#account-db';
import { bootstrapPassword, changePassword } from '#accounts/password';

import { connectAi } from './app-ai';
import * as worker from './budget-worker';
import { setAiEnabled } from './store';

vi.mock('./budget-worker', async () => {
  class AiCallError extends Error {}
  return {
    AiCallError,
    callBudgetTool: vi.fn(),
    undoInBudget: vi.fn(),
    stopBudgetWorker: vi.fn(),
  };
});

const HOST = 'budget.example';
const BASE = `http://${HOST}`;
const CLAUDE = 'https://claude.ai/api/mcp/auth_callback';
const PASSWORD = 'correct horse';

const app = express();
app.use(express.json());
connectAi(app);
app.get('/{*splat}', (_req, res) => {
  res.send('the web app');
});

const db = getAccountDb();
// The user of a server with a password has no name. Test files share the
// database, so one that is there already is used, and stays.
const found = db.first("SELECT id FROM users WHERE user_name = ''");
const userId: string = found?.id ?? randomUUID();
const sessionToken = randomUUID();
let fileId: string;
let lockedFileId: string;

beforeAll(async () => {
  db.mutate(
    "INSERT OR IGNORE INTO users (id, user_name, display_name, enabled, owner, role) VALUES (?, '', '', 1, 1, 'ADMIN')",
    [userId],
  );
  db.mutate(
    'INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, -1)',
    [sessionToken, userId],
  );
  await bootstrapPassword(PASSWORD);
});

afterAll(() => {
  db.mutate('DELETE FROM sessions WHERE user_id = ?', [userId]);
  db.mutate('DELETE FROM ai_changes');
  db.mutate('DELETE FROM ai_settings');
  db.mutate('DELETE FROM ai_clients');
  db.mutate('DELETE FROM files WHERE owner = ?', [userId]);
  if (!found) db.mutate('DELETE FROM users WHERE id = ?', [userId]);
  db.mutate('DELETE FROM auth');
  db.mutate("DELETE FROM server_prefs WHERE key = 'guapwise-ai-enabled'");
});

beforeEach(() => {
  vi.resetAllMocks();
  setAiEnabled(true);
  db.mutate('DELETE FROM ai_grants');
  db.mutate('DELETE FROM files WHERE owner = ?', [userId]);
  fileId = randomUUID();
  lockedFileId = randomUUID();
  db.mutate('INSERT INTO files (id, owner, name) VALUES (?, ?, ?)', [
    fileId,
    userId,
    'Home <b>budget</b>',
  ]);
  db.mutate(
    'INSERT INTO files (id, owner, name, encrypt_keyid) VALUES (?, ?, ?, ?)',
    [lockedFileId, userId, 'Locked', 'key'],
  );
});

function get(path: string) {
  return request(app).get(path).set('Host', HOST);
}

function post(path: string) {
  return request(app).post(path).set('Host', HOST);
}

async function register(redirectUris = [CLAUDE], name = 'Claude') {
  const { body } = await post('/ai/oauth/register')
    .send({ client_name: name, redirect_uris: redirectUris })
    .expect(201);
  return String(body.client_id);
}

const verifier = randomBytes(32).toString('base64url');

function authorizeUrl(clientId: string, more: Record<string, string> = {}) {
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: CLAUDE,
    state: 'a b',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    resource: `${BASE}/mcp`,
    ...more,
  });
  return `/ai/oauth/authorize?${query.toString()}`;
}

async function openPage(url: string) {
  const page = await get(url).expect(200);
  const cookie = String(page.headers['set-cookie']).split(';')[0];
  const [, id] = /name="request" value="([^"]+)"/.exec(page.text) ?? [];
  const answer = (fields: Record<string, string>, withCookie = cookie) =>
    post('/ai/oauth/authorize')
      .set('Cookie', withCookie)
      .type('form')
      .send({ request: id, ...fields });
  return { page, answer };
}

async function signIn(url: string) {
  const opened = await openPage(url);
  const allow = await opened
    .answer({ answer: 'sign-in', password: PASSWORD })
    .expect(200);
  return { ...opened, allow };
}

async function getCode(clientId: string, permission = 'look') {
  const { answer } = await signIn(authorizeUrl(clientId));
  const back = await answer({
    answer: 'yes',
    budget: fileId,
    permission,
  }).expect(303);
  return String(new URL(back.headers.location).searchParams.get('code'));
}

function exchange(clientId: string, code: string, more = {}) {
  return post('/ai/oauth/token')
    .type('form')
    .send({
      grant_type: 'authorization_code',
      client_id: clientId,
      code,
      redirect_uri: CLAUDE,
      code_verifier: verifier,
      resource: `${BASE}/mcp`,
      ...more,
    });
}

async function connect(permission = 'look') {
  const clientId = await register();
  const { body } = await exchange(
    clientId,
    await getCode(clientId, permission),
  ).expect(200);
  return {
    clientId,
    access: String(body.access_token),
    refresh: String(body.refresh_token),
  };
}

function refresh(clientId: string, token: string) {
  return post('/ai/oauth/token').type('form').send({
    grant_type: 'refresh_token',
    client_id: clientId,
    refresh_token: token,
  });
}

/** One MCP call, as today's apps send it. */
async function rpc(access: string, method: string, params: object = {}) {
  const response = await post('/mcp')
    .set('Authorization', `Bearer ${access}`)
    .set('Accept', 'application/json, text/event-stream')
    .set('MCP-Protocol-Version', '2025-06-18')
    .send({ jsonrpc: '2.0', id: 1, method, params });
  if (response.status !== 200) return { status: response.status };
  const data = /^data: (\{.*)$/m.exec(response.text)?.[1] ?? response.text;
  return { status: 200, ...JSON.parse(data) };
}

async function call(access: string, name: string, args: object = {}) {
  const { result } = await rpc(access, 'tools/call', { name, arguments: args });
  const { text } = result.content[0];
  return {
    isError: result.isError === true,
    value: text.startsWith('{') ? JSON.parse(text) : text,
  };
}

function settings(method: 'get' | 'post' | 'delete', path: string) {
  return request(app)
    [method](`/ai/budgets/${fileId}${path}`)
    .set('X-ACTUAL-TOKEN', sessionToken);
}

describe('the switch', () => {
  it('hides everything while off', async () => {
    const { access } = await connect();
    await request(app)
      .post('/ai/enabled')
      .set('X-ACTUAL-TOKEN', sessionToken)
      .send({ enabled: false })
      .expect(200);
    for (const path of [
      '/.well-known/oauth-protected-resource',
      '/.well-known/oauth-protected-resource/mcp',
      '/.well-known/oauth-authorization-server',
      '/ai/oauth/authorize',
    ]) {
      await get(path).expect(404);
    }
    expect((await rpc(access, 'tools/list')).status).toBe(404);
    expect((await settings('get', '/status')).body.data).toMatchObject({
      enabled: false,
      canSwitch: true,
    });
    setAiEnabled(true);
    expect((await rpc(access, 'tools/list')).status).toBe(200);
  });

  it('is for admins, and for people who signed in', async () => {
    const refused = await request(app)
      .post('/ai/enabled')
      .set('X-ACTUAL-TOKEN', 'valid-token-user')
      .send({ enabled: false });
    expect(refused.status).toBe(403);
    await request(app).post('/ai/enabled').send({ enabled: false }).expect(401);
    await request(app)
      .get(`/ai/budgets/${fileId}/status`)
      .set('X-ACTUAL-TOKEN', 'valid-token-user')
      .expect(404);
  });
});

describe('letting an app in', () => {
  it('tells apps where to go', async () => {
    const refused = await post('/mcp').send({}).expect(401);
    expect(refused.headers['www-authenticate']).toContain(
      `resource_metadata="${BASE}/.well-known/oauth-protected-resource/mcp"`,
    );
    const resource = await get('/.well-known/oauth-protected-resource/mcp');
    expect(resource.body).toMatchObject({
      resource: `${BASE}/mcp`,
      authorization_servers: [BASE],
    });
    const server = await get('/.well-known/oauth-authorization-server');
    expect(server.body).toMatchObject({
      issuer: BASE,
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
    });
    await get('/.well-known/openid-configuration').expect(404);
  });

  it('asks for the password, then the budget and the permission', async () => {
    const clientId = await register();
    const { page, answer } = await openPage(authorizeUrl(clientId));
    expect(page.text).toContain('Connect Claude to your budget');
    expect(page.text).not.toContain('does not know this app');
    expect(page.text).not.toContain('Home');
    expect(page.headers['content-security-policy']).toContain(
      "form-action 'self' https://claude.ai; frame-ancestors 'none'",
    );

    const wrong = await answer({ answer: 'sign-in', password: 'nope' });
    expect(wrong.status).toBe(401);
    expect(wrong.text).toContain('not right');
    // Skipping the password gets nowhere
    await answer({ answer: 'yes', budget: fileId, permission: 'look' }).expect(
      400,
    );

    const allow = await answer({ answer: 'sign-in', password: PASSWORD });
    expect(allow.text).toContain('Home &#60;b&#62;budget');
    expect(allow.text).toMatch(/value="look" required checked/);
    expect(allow.text).not.toMatch(/value="change" required checked/);
    await answer({
      answer: 'yes',
      budget: lockedFileId,
      permission: 'look',
    }).expect(400);

    const back = await answer({
      answer: 'yes',
      budget: fileId,
      permission: 'look',
    }).expect(303);
    const url = new URL(back.headers.location);
    expect(url.origin + url.pathname).toBe(CLAUDE);
    expect(url.searchParams.get('state')).toBe('a b');
    expect(url.searchParams.get('iss')).toBe(BASE);
  });

  it('only answers the browser that asked', async () => {
    const { answer } = await openPage(authorizeUrl(await register()));
    const refused = await answer(
      { answer: 'sign-in', password: PASSWORD },
      'guapwise_ai=x',
    );
    expect(refused.status).toBe(400);
  });

  it('can be refused', async () => {
    const { page, answer } = await openPage(authorizeUrl(await register()));
    // Enter in the password box presses the first button of that form
    const [first] = /<button(?! form=)[^>]*>/.exec(page.text) ?? [];
    expect(first).toContain('value="sign-in"');
    const back = await answer({ answer: 'no' }).expect(303);
    expect(new URL(back.headers.location).searchParams.get('error')).toBe(
      'access_denied',
    );
  });

  it('warns about apps it does not know, whatever they are called', async () => {
    const evil = 'https://claude.ai.evil.example/cb';
    const clientId = await register([evil], 'Claude');
    const { page } = await openPage(
      authorizeUrl(clientId, { redirect_uri: evil }),
    );
    expect(page.text).toContain('does not know this app');
    expect(page.text).toContain('claude.ai.evil.example');
  });

  it('never sends anyone to an address that was not registered', async () => {
    const clientId = await register();
    for (const url of [
      authorizeUrl(clientId, { redirect_uri: 'https://evil.example/' }),
      authorizeUrl('nobody'),
    ]) {
      const page = await get(url).expect(400);
      expect(page.headers.location).toBeUndefined();
    }
    for (const uri of [
      'http://evil.example/cb',
      // oxlint-disable-next-line no-script-url -- what a bad app could send
      'javascript:alert(1)',
      'https://a:b@evil.example/',
    ]) {
      await post('/ai/oauth/register')
        .send({ redirect_uris: [uri] })
        .expect(400);
    }
  });

  it('lets an app on this computer pick its port', async () => {
    const clientId = await register(['http://localhost/callback']);
    const { page } = await openPage(
      authorizeUrl(clientId, {
        redirect_uri: 'http://localhost:51234/callback',
      }),
    );
    expect(page.text).toContain('this computer');
    await get(
      authorizeUrl(clientId, { redirect_uri: 'http://localhost:51234/other' }),
    ).expect(400);
  });

  it('needs PKCE and this very server', async () => {
    const clientId = await register();
    for (const [more, error] of [
      [{ code_challenge_method: 'plain' }, 'invalid_request'],
      [{ resource: 'https://other.example/mcp' }, 'invalid_target'],
      [{ response_type: 'token' }, 'unsupported_response_type'],
    ] as const) {
      const back = await get(authorizeUrl(clientId, more)).expect(303);
      expect(new URL(back.headers.location).searchParams.get('error')).toBe(
        error,
      );
    }
  });

  it('is no stepping stone to a page of a stranger', async () => {
    const evil = 'https://evil.example/cb';
    const clientId = await register([evil]);
    const page = await get(
      authorizeUrl(clientId, { redirect_uri: evil, response_type: 'token' }),
    ).expect(400);
    expect(page.headers.location).toBeUndefined();
    expect(page.text).toContain('unsupported_response_type');
  });

  it('starts over when the password changes halfway', async () => {
    const clientId = await register();
    const { answer } = await signIn(authorizeUrl(clientId));
    const code = await getCode(clientId);
    await changePassword(PASSWORD);
    const page = await answer({
      answer: 'yes',
      budget: fileId,
      permission: 'look',
    }).expect(400);
    expect(page.text).toContain('type="password"');
    await exchange(clientId, code).expect(400);
    db.mutate(
      'INSERT OR IGNORE INTO sessions (token, user_id, expires_at) VALUES (?, ?, -1)',
      [sessionToken, userId],
    );
  });
});

describe('tokens', () => {
  it('gives them once per code, to the app that asked', async () => {
    const clientId = await register();
    const code = await getCode(clientId);
    expect((await exchange(clientId, code)).status).toBe(200);
    expect((await exchange(clientId, code)).status).toBe(400);
    for (const more of [
      { code_verifier: 'x'.repeat(43) },
      { client_id: 'other' },
      { redirect_uri: 'https://claude.ai/other' },
      { resource: 'https://other.example/mcp' },
    ]) {
      await exchange(clientId, await getCode(clientId), more).expect(400);
    }
  });

  it('keeps no token anyone could read', async () => {
    const { access, refresh: token } = await connect();
    const stored = JSON.stringify(db.all('SELECT * FROM ai_tokens'));
    expect(stored).not.toContain(access);
    expect(stored).not.toContain(token);
  });

  it('renews, and ends when an old one turns up late', async () => {
    const { clientId, refresh: first } = await connect();
    const { body } = await refresh(clientId, first).expect(200);
    expect((await rpc(body.access_token, 'tools/list')).status).toBe(200);
    // Our answer got lost: once more is fine
    await refresh(clientId, first).expect(200);
    await refresh('other', body.refresh_token).expect(400);

    db.mutate('UPDATE ai_tokens SET replaced_at = replaced_at - 120');
    const late = await refresh(clientId, first).expect(400);
    expect(late.body.error).toBe('invalid_grant');
    expect((await rpc(body.access_token, 'tools/list')).status).toBe(401);
  });

  it('expires', async () => {
    const { access } = await connect();
    db.mutate("UPDATE ai_tokens SET expires_at = 1 WHERE kind = 'access'");
    expect((await rpc(access, 'tools/list')).status).toBe(401);
  });

  it('ends with the budget, the connection, or a new password', async () => {
    const first = await connect();
    db.mutate('UPDATE files SET deleted = 1 WHERE id = ?', [fileId]);
    expect((await rpc(first.access, 'tools/list')).status).toBe(401);
    db.mutate('UPDATE files SET deleted = 0 WHERE id = ?', [fileId]);
    expect((await rpc(first.access, 'tools/list')).status).toBe(200);

    const { body } = await settings('get', '/status');
    expect(body.data.connections).toMatchObject([
      { name: 'Claude', host: 'claude.ai', permission: 'look' },
    ]);
    await settings(
      'delete',
      `/connections/${body.data.connections[0].id}`,
    ).expect(200);
    expect((await rpc(first.access, 'tools/list')).status).toBe(401);

    const second = await connect();
    await changePassword(PASSWORD);
    expect((await rpc(second.access, 'tools/list')).status).toBe(401);
    db.mutate(
      'INSERT OR IGNORE INTO sessions (token, user_id, expires_at) VALUES (?, ?, -1)',
      [sessionToken, userId],
    );
  });
});

describe('what an AI may do', () => {
  const change = {
    summary: 'Split a receipt',
    accounts: ['bank'],
    cells: [
      {
        dataset: 'transactions',
        row: 'a',
        column: 'category',
        before: null,
        after: 'food',
        how: 'restore' as const,
      },
    ],
  };

  it('offers and runs only what the permission allows', async () => {
    const { access } = await connect('look');
    const names = async () =>
      (await rpc(access, 'tools/list')).result.tools.map(
        (tool: { name: string }) => tool.name,
      );
    expect(await names()).toContain('list_transactions');
    expect(await names()).not.toContain('add_transactions');
    const refused = await call(access, 'assign_money', {
      month: '2026-12',
      how: 'set',
      categories: [{ category: 'Food', amount: 1 }],
    });
    expect(refused).toMatchObject({ isError: true });
    expect(refused.value).toContain('can only look');
    expect(worker.callBudgetTool).not.toHaveBeenCalled();

    // Allowed in Settings: counts at once
    const { body } = await settings('get', '/status');
    await settings('post', `/connections/${body.data.connections[0].id}`)
      .send({ permission: 'change' })
      .expect(200);
    expect(await names()).toContain('add_transactions');
  });

  it('offers ready-made questions that fit the permission', async () => {
    const { access } = await connect('look');
    const list = (await rpc(access, 'prompts/list')).result.prompts;
    const names = list.map((prompt: { name: string }) => prompt.name);
    expect(names).toContain('can_i_afford');
    expect(names).not.toContain('tidy_up');
    const { result } = await rpc(access, 'prompts/get', {
      name: 'can_i_afford',
      arguments: { what: 'a bike of 400' },
    });
    const { text } = result.messages[0].content;
    expect(text).toContain('Can I afford this: a bike of 400');
    expect(text).not.toMatch(/[{}]/);
  });

  it('marks the tools that write over something', async () => {
    const { access } = await connect('change');
    const { tools } = (await rpc(access, 'tools/list')).result;
    const hints = Object.fromEntries(
      tools.map(
        (tool: { name: string; annotations: { destructiveHint: boolean } }) => [
          tool.name,
          tool.annotations.destructiveHint,
        ],
      ),
    );
    expect(hints).toMatchObject({
      close_account: true,
      remove_transactions: true,
      add_bill: false,
      get_overview: false,
    });
  });

  it('passes on the hidden accounts and the money rules', async () => {
    const { access } = await connect('look');
    await settings('post', '/settings')
      .send({ hiddenAccounts: ['secret'] })
      .expect(200);
    await settings('post', '/settings')
      .send({ rules: 'Rent first.' })
      .expect(200);
    await settings('post', '/settings').send({ rules: 5 }).expect(400);
    vi.mocked(worker.callBudgetTool).mockResolvedValue({
      result: { ok: 1 },
      change: null,
    });
    expect(await call(access, 'get_overview')).toEqual({
      isError: false,
      value: { ok: 1 },
    });
    expect(worker.callBudgetTool).toHaveBeenCalledWith(
      expect.objectContaining({ fileId, userId }),
      'get_overview',
      {},
      expect.any(Function),
      false,
    );
    const [, , , getAccess] = vi.mocked(worker.callBudgetTool).mock.calls[0];
    expect(getAccess()).toEqual({
      permission: 'look',
      hiddenAccounts: ['secret'],
      rules: 'Rent first.',
    });
    const hello = await rpc(access, 'initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    });
    expect(hello.result.instructions).toContain('Rent first.');
    await settings('post', '/settings').send({ hiddenAccounts: [], rules: '' });
  });

  it('lists changes and undoes each once, from the AI or the app', async () => {
    const { access } = await connect('change');
    vi.mocked(worker.callBudgetTool).mockResolvedValue({
      result: { done: 'yes' },
      change,
    });
    const split = { id: 'a', splits: [{ amount: -1 }, { amount: -2 }] };
    const first = await call(access, 'update_transactions', {
      transactions: [split],
    });
    const second = await call(access, 'update_transactions', {
      transactions: [split],
    });
    expect((await call(access, 'list_changes')).value.changes).toMatchObject([
      { id: second.value.change_id, what: 'Split a receipt', by: 'Claude' },
      { id: first.value.change_id },
    ]);

    // The AI undoes the first
    vi.mocked(worker.undoInBudget).mockRejectedValueOnce(new Error('crash'));
    const args = { change_id: first.value.change_id };
    expect((await call(access, 'undo_change', args)).isError).toBe(true);
    vi.mocked(worker.undoInBudget).mockResolvedValue({ kept: 0 });
    expect((await call(access, 'undo_change', args)).isError).toBe(false);
    expect((await call(access, 'undo_change', args)).value).toContain(
      'undone already',
    );
    await settings('post', `/changes/${args.change_id}/undo`).expect(409);

    // The app undoes the second itself
    const undo = await settings(
      'post',
      `/changes/${second.value.change_id}/undo`,
    ).expect(200);
    expect(undo.body.data.cells).toEqual(change.cells);
    const { body } = await settings('get', '/changes');
    expect(body.data).toHaveLength(2);
    expect(
      body.data.every((each: { undoneAt: number | null }) => each.undoneAt),
    ).toBe(true);

    // Hidden later: the AI no longer sees what it did there
    await settings('post', '/settings').send({ hiddenAccounts: ['bank'] });
    expect((await call(access, 'list_changes')).value.changes).toEqual([]);
    await settings('post', '/settings').send({ hiddenAccounts: [] });
  });

  it('looks again at what is allowed when a waiting call gets its turn', async () => {
    const { access } = await connect('change');
    vi.mocked(worker.callBudgetTool).mockResolvedValue({
      result: {},
      change: null,
    });
    await call(access, 'assign_money', {
      month: '2026-12',
      how: 'set',
      categories: [{ category: 'Food', amount: 1 }],
    });
    const [, , , getAccess] = vi.mocked(worker.callBudgetTool).mock.calls[0];
    expect(getAccess().permission).toBe('change');
    const { body } = await settings('get', '/status');
    const connection = `/connections/${body.data.connections[0].id}`;
    await settings('post', connection).send({ permission: 'look' });
    expect(getAccess).toThrow('can only look');
    await settings('delete', connection).expect(200);
    expect(getAccess).toThrow('was ended');
  });

  it('passes on mistakes in words, and hides what broke', async () => {
    const { access } = await connect('look');
    expect(
      (await call(access, 'get_budget_month', { month: 'June' })).value,
    ).toContain('arguments.month');
    vi.mocked(worker.callBudgetTool).mockRejectedValueOnce(
      new worker.AiCallError('No accounts found for "x".'),
    );
    expect((await call(access, 'list_accounts')).value).toBe(
      'No accounts found for "x".',
    );
    vi.mocked(worker.callBudgetTool).mockRejectedValueOnce(
      new Error('/secret/path broke'),
    );
    expect((await call(access, 'list_accounts')).value).not.toContain('secret');
  });
});
