// GuapWise: the one budget the "Connect your AI" process may read and write.
// The token only lives in memory, for as long as that process runs.
import { randomBytes } from 'node:crypto';

export type AiWorkerAccess = { userId: string; fileId: string };

export const AI_WORKER_TOKEN_PREFIX = 'aiw_';

const tokens = new Map<string, AiWorkerAccess>();

export function createWorkerToken(access: AiWorkerAccess): string {
  const token = AI_WORKER_TOKEN_PREFIX + randomBytes(32).toString('base64url');
  tokens.set(token, access);
  return token;
}

export function dropWorkerToken(token: string) {
  tokens.delete(token);
}

export function findWorkerAccess(token: string): AiWorkerAccess | null {
  return tokens.get(token) ?? null;
}
