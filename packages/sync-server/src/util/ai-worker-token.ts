// GuapWise: the one budget the "Connect your AI" process may read, and write
// only while a connection with "Look and change" is asking for a change.
// The token only lives in memory, for as long as that process runs.
import { randomBytes } from 'node:crypto';

export type AiWorkerAccess = { userId: string; fileId: string };

export const AI_WORKER_TOKEN_PREFIX = 'aiw_';

const tokens = new Map<string, AiWorkerAccess & { canWrite: boolean }>();

export function createWorkerToken(access: AiWorkerAccess): string {
  const token = AI_WORKER_TOKEN_PREFIX + randomBytes(32).toString('base64url');
  tokens.set(token, { ...access, canWrite: false });
  return token;
}

/** Opens the budget for changes, or closes it again. */
export function setWorkerCanWrite(token: string, canWrite: boolean) {
  const access = tokens.get(token);
  if (access) access.canWrite = canWrite;
}

export function dropWorkerToken(token: string) {
  tokens.delete(token);
}

export function findWorkerAccess(
  token: string,
): (AiWorkerAccess & { canWrite: boolean }) | null {
  return tokens.get(token) ?? null;
}
