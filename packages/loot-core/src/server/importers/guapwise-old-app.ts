// GuapWise: importing straight from the old app with a personal access token.
//
// The token is only ever held in memory for the length of the import. It goes
// to the old app's own address, and nowhere else, except to the user's own
// GuapWise server when the browser is not allowed to call the old app itself
// (the server then makes the call for it; see sync-server/src/app-import-proxy).
import * as asyncStorage from '#platform/server/asyncStorage';
import { fetch } from '#platform/server/fetch';
import { logger } from '#platform/server/log';
import { getOwnServer } from '#server/server-config';
import {
  looksLikeFullPlan,
  OLD_APP_API,
  problemForStatus,
  readPlanList,
  sortPlans,
} from '#shared/guapwise-token-import';
import type {
  PlanChoice,
  TokenImportProblem,
} from '#shared/guapwise-token-import';

const TIMEOUT_MS = 60 * 1000;

export class TokenImportError extends Error {
  constructor(readonly problem: TokenImportProblem) {
    super(problem);
  }
}

type Answer = { status: number; body: unknown };

async function readBody(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

/** The browser (or app) asks the old app itself. */
async function askDirect(path: string, token: string): Promise<Answer> {
  const response = await fetch(`${OLD_APP_API}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return { status: response.status, body: await readBody(response) };
}

/** The user's own server asks the old app for it. */
async function askViaServer(
  path: string,
  token: string,
): Promise<Answer | null> {
  const userToken = await asyncStorage.getItem('user-token');
  const server = getOwnServer();
  if (!userToken || !server) return null;
  const isList = path === '/plans';
  const response = await fetch(
    `${server.IMPORT_SERVER}/${isList ? 'plans' : 'plan'}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-ACTUAL-TOKEN': userToken,
      },
      body: JSON.stringify({
        accessToken: token,
        planId: isList ? undefined : path.split('/').pop(),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    },
  );
  if (response.status === 404) return null; // an older server
  const reply = (await readBody(response)) as {
    status?: string;
    data?: Answer;
  } | null;
  if (response.status !== 200 || reply?.status !== 'ok' || !reply.data) {
    return null;
  }
  return reply.data;
}

/**
 * Asks the old app; if the browser cannot reach it (the answer is a network
 * error, which is also what a blocked call looks like), asks again through
 * the user's server when there is one.
 */
async function ask(path: string, token: string): Promise<Answer> {
  try {
    return await askDirect(path, token);
  } catch (error) {
    logger.log('Direct call to the old app failed, trying the server', error);
  }
  try {
    const viaServer = await askViaServer(path, token);
    if (viaServer) return viaServer;
  } catch (error) {
    logger.log('Call through the server failed', error);
  }
  throw new TokenImportError('blocked');
}

/** Tries the current address, then the old one the old app still answers on. */
async function askWithFallback(
  path: string,
  oldPath: string,
  token: string,
): Promise<Answer> {
  const answer = await ask(path, token);
  return answer.status === 404 ? ask(oldPath, token) : answer;
}

function check(answer: Answer) {
  if (answer.status !== 200) {
    throw new TokenImportError(problemForStatus(answer.status));
  }
}

export async function listPlans(token: string): Promise<PlanChoice[]> {
  const answer = await askWithFallback('/plans', '/budgets', token);
  check(answer);
  const plans = sortPlans(readPlanList(answer.body));
  if (plans.length === 0) throw new TokenImportError('no-plans');
  return plans;
}

/** The whole budget, as the bytes the importer reads. */
export async function downloadPlan(
  token: string,
  planId: string,
): Promise<ArrayBuffer> {
  const answer = await askWithFallback(
    `/plans/${planId}`,
    `/budgets/${planId}`,
    token,
  );
  check(answer);
  if (!looksLikeFullPlan(answer.body)) throw new TokenImportError('unknown');
  const bytes = new TextEncoder().encode(JSON.stringify(answer.body));
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}
