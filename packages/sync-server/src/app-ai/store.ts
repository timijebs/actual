// GuapWise: what "Connect your AI" keeps on the server: the switch, who is
// connected with which permission, and what they changed.
import { createHash, randomBytes, randomUUID } from 'node:crypto';

import type {
  AiChange,
  AiChangeInfo,
  AiConnection,
  AiPermission,
} from '@actual-app/core/shared/guapwise-ai';

import { getAccountDb, getServerPrefs, setServerPrefs } from '#account-db';
import { canAccessActiveFile } from '#services/user-service';

const ENABLED_PREF = 'guapwise-ai-enabled';

export const ACCESS_SECONDS = 60 * 60;
/** From the last use: a connection used every month never ends. */
const REFRESH_SECONDS = 90 * 24 * 60 * 60;
/** An app that lost our answer may ask once more with its old token. */
const REPLACED_GRACE_SECONDS = 60;
const MAX_CHANGES = 500;
const MAX_CLIENTS = 500;

function now() {
  return Math.floor(Date.now() / 1000);
}

function secret(prefix: string) {
  return `${prefix}_${randomBytes(32).toString('base64url')}`;
}

export function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

export function isAiEnabled(): boolean {
  return getServerPrefs()[ENABLED_PREF] === 'true';
}

export function setAiEnabled(enabled: boolean) {
  setServerPrefs({ [ENABLED_PREF]: String(enabled) });
}

export type AiClient = {
  id: string;
  name: string;
  redirectUris: string[];
};

export function registerClient(
  name: string,
  redirectUris: string[],
): AiClient & { createdAt: number } {
  const db = getAccountDb();
  const id = randomUUID();
  const createdAt = now();
  // Anyone can register, so apps that never got a yes don't pile up
  db.mutate(
    'DELETE FROM ai_clients WHERE last_used_at IS NULL AND created_at < ?',
    [createdAt - 24 * 60 * 60],
  );
  db.mutate(
    `DELETE FROM ai_clients WHERE last_used_at IS NULL AND id NOT IN (
       SELECT id FROM ai_clients ORDER BY created_at DESC LIMIT ?)`,
    [MAX_CLIENTS],
  );
  db.mutate(
    `INSERT INTO ai_clients (id, name, redirect_uris, created_at)
     VALUES (?, ?, ?, ?)`,
    [id, name, JSON.stringify(redirectUris), createdAt],
  );
  return { id, name, redirectUris, createdAt };
}

export function findRegisteredClient(id: string): AiClient | null {
  const row: { name: string; redirect_uris: string } | null =
    getAccountDb().first(
      'SELECT name, redirect_uris FROM ai_clients WHERE id = ?',
      [id],
    );
  return (
    row && { id, name: row.name, redirectUris: JSON.parse(row.redirect_uris) }
  );
}

type GrantRow = {
  id: string;
  user_id: string;
  file_id: string;
  client_id: string;
  client_name: string;
  client_host: string;
  permission: AiPermission;
  created_at: number;
  last_used_at: number | null;
};

export type AiGrant = {
  id: string;
  userId: string;
  fileId: string;
  clientName: string;
  permission: AiPermission;
};

function toGrant(row: GrantRow): AiGrant {
  return {
    id: row.id,
    userId: row.user_id,
    fileId: row.file_id,
    clientName: row.client_name,
    permission: row.permission,
  };
}

export type AiTokens = { access: string; refresh: string };

function issueTokens(grantId: string): AiTokens {
  const db = getAccountDb();
  const time = now();
  const tokens = { access: secret('gwa'), refresh: secret('gwr') };
  db.mutate('DELETE FROM ai_tokens WHERE expires_at < ?', [time]);
  for (const [kind, token, seconds] of [
    ['access', tokens.access, ACCESS_SECONDS],
    ['refresh', tokens.refresh, REFRESH_SECONDS],
  ] as const) {
    db.mutate(
      `INSERT INTO ai_tokens (hash, grant_id, kind, expires_at)
       VALUES (?, ?, ?, ?)`,
      [digest(token), grantId, kind, time + seconds],
    );
  }
  return tokens;
}

/** Makes a connection the user said yes to; the same app connects anew. */
export function createGrant(grant: {
  userId: string;
  fileId: string;
  clientId: string;
  clientName: string;
  clientHost: string;
  permission: AiPermission;
}): AiTokens {
  const db = getAccountDb();
  return db.transaction(() => {
    db.mutate(
      'DELETE FROM ai_grants WHERE user_id = ? AND client_id = ? AND file_id = ?',
      [grant.userId, grant.clientId, grant.fileId],
    );
    db.mutate('UPDATE ai_clients SET last_used_at = ? WHERE id = ?', [
      now(),
      grant.clientId,
    ]);
    const id = randomUUID();
    db.mutate(
      `INSERT INTO ai_grants (id, user_id, file_id, client_id, client_name,
         client_host, permission, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        grant.userId,
        grant.fileId,
        grant.clientId,
        grant.clientName,
        grant.clientHost,
        grant.permission,
        now(),
      ],
    );
    return issueTokens(id);
  });
}

/** The budget must still be there, unlocked, and the user's to open. */
export function canUseBudget(fileId: string, userId: string): boolean {
  const db = getAccountDb();
  return (
    db.first('SELECT id FROM users WHERE id = ? AND enabled = 1', [userId]) !=
      null &&
    canAccessActiveFile(fileId, userId) &&
    !isEncrypted(fileId)
  );
}

export function isEncrypted(fileId: string): boolean {
  return (
    getAccountDb().first(
      'SELECT id FROM files WHERE id = ? AND encrypt_keyid IS NOT NULL',
      [fileId],
    ) != null
  );
}

function findToken(token: unknown, kind: 'access' | 'refresh') {
  if (typeof token !== 'string') return null;
  const row:
    | (GrantRow & { expires_at: number; replaced_at: number | null })
    | null = getAccountDb().first(
    `SELECT ai_grants.*, ai_tokens.expires_at, ai_tokens.replaced_at
       FROM ai_tokens JOIN ai_grants ON ai_grants.id = ai_tokens.grant_id
       WHERE ai_tokens.hash = ? AND ai_tokens.kind = ?`,
    [digest(token), kind],
  );
  if (!row || row.expires_at < now()) return null;
  return canUseBudget(row.file_id, row.user_id) ? row : null;
}

/** Whose connection an access token is, checked anew on every call. */
export function findGrant(accessToken: string): AiGrant | null {
  const row = findToken(accessToken, 'access');
  if (!row) return null;
  const time = now();
  if ((row.last_used_at ?? 0) < time - 30) {
    getAccountDb().mutate(
      'UPDATE ai_grants SET last_used_at = ? WHERE id = ?',
      [time, row.id],
    );
  }
  return toGrant(row);
}

/** New tokens for old ones; null when the app has to ask the user again. */
export function refreshGrant(
  refreshToken: unknown,
  clientId: unknown,
): AiTokens | null {
  const db = getAccountDb();
  return db.transaction(() => {
    const row = findToken(refreshToken, 'refresh');
    if (!row || row.client_id !== clientId) return null;
    const time = now();
    if (
      row.replaced_at != null &&
      row.replaced_at < time - REPLACED_GRACE_SECONDS
    ) {
      // Used long after it was replaced: someone else may hold a copy
      db.mutate('DELETE FROM ai_grants WHERE id = ?', [row.id]);
      return null;
    }
    db.mutate(
      'UPDATE ai_tokens SET replaced_at = ? WHERE hash = ? AND replaced_at IS NULL',
      [time, digest(String(refreshToken))],
    );
    return issueTokens(row.id);
  });
}

/** Lets an app end its own connection. */
export function revokeToken(token: unknown) {
  if (typeof token !== 'string') return;
  getAccountDb().mutate(
    'DELETE FROM ai_grants WHERE id IN (SELECT grant_id FROM ai_tokens WHERE hash = ?)',
    [digest(token)],
  );
}

export function listConnections(
  userId: string,
  fileId: string,
): AiConnection[] {
  const rows: GrantRow[] = getAccountDb().all(
    `SELECT * FROM ai_grants WHERE user_id = ? AND file_id = ?
     ORDER BY created_at DESC, id`,
    [userId, fileId],
  );
  return rows.map(row => ({
    id: row.id,
    name: row.client_name,
    host: row.client_host,
    permission: row.permission,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
  }));
}

export function setConnectionPermission(
  id: string,
  userId: string,
  permission: AiPermission,
): boolean {
  return (
    getAccountDb().mutate(
      'UPDATE ai_grants SET permission = ? WHERE id = ? AND user_id = ?',
      [permission, id, userId],
    ).changes > 0
  );
}

export function disconnect(id: string, userId: string): boolean {
  return (
    getAccountDb().mutate(
      'DELETE FROM ai_grants WHERE id = ? AND user_id = ?',
      [id, userId],
    ).changes > 0
  );
}

export type AiSettings = { hiddenAccounts: string[]; rules: string };

export function getAiSettings(fileId: string): AiSettings {
  const row: { hidden_accounts: string; rules: string } | null =
    getAccountDb().first(
      'SELECT hidden_accounts, rules FROM ai_settings WHERE file_id = ?',
      [fileId],
    );
  return row
    ? { hiddenAccounts: JSON.parse(row.hidden_accounts), rules: row.rules }
    : { hiddenAccounts: [], rules: '' };
}

export function saveAiSettings(
  fileId: string,
  { hiddenAccounts, rules }: AiSettings,
) {
  getAccountDb().mutate(
    `INSERT INTO ai_settings (file_id, hidden_accounts, rules) VALUES (?, ?, ?)
     ON CONFLICT (file_id) DO UPDATE SET
       hidden_accounts = excluded.hidden_accounts, rules = excluded.rules`,
    [fileId, JSON.stringify(hiddenAccounts), rules],
  );
}

export function addChange(
  { fileId, clientName }: AiGrant,
  change: AiChange,
): string {
  const db = getAccountDb();
  const id = randomUUID();
  db.mutate(
    `INSERT INTO ai_changes (id, file_id, client_name, summary, accounts,
       cells, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      fileId,
      clientName,
      change.summary,
      JSON.stringify(change.accounts),
      JSON.stringify(change.cells),
      now(),
    ],
  );
  db.mutate(
    `DELETE FROM ai_changes WHERE file_id = ? AND rowid NOT IN (
       SELECT rowid FROM ai_changes WHERE file_id = ?
       ORDER BY rowid DESC LIMIT ?)`,
    [fileId, fileId, MAX_CHANGES],
  );
  return id;
}

type ChangeRow = {
  id: string;
  client_name: string;
  summary: string;
  accounts: string;
  created_at: number;
  undone_at: number | null;
};

/** Newest first; changes that touch an account in `hidden` are left out. */
export function listChanges(
  fileId: string,
  limit: number,
  hidden: string[] = [],
): AiChangeInfo[] {
  const rows: ChangeRow[] = getAccountDb().all(
    `SELECT id, client_name, summary, accounts, created_at, undone_at
     FROM ai_changes WHERE file_id = ? ORDER BY rowid DESC LIMIT ?`,
    [fileId, MAX_CHANGES],
  );
  return rows
    .filter(row => {
      const accounts: string[] = JSON.parse(row.accounts);
      return !accounts.some(id => hidden.includes(id));
    })
    .slice(0, limit)
    .map(row => ({
      id: row.id,
      client: row.client_name,
      summary: row.summary,
      createdAt: row.created_at,
      undoneAt: row.undone_at,
    }));
}

export function getChange(
  id: string,
  fileId: string,
): (AiChange & { undoneAt: number | null }) | null {
  const row: (ChangeRow & { cells: string }) | null = getAccountDb().first(
    'SELECT * FROM ai_changes WHERE id = ? AND file_id = ?',
    [id, fileId],
  );
  return (
    row && {
      summary: row.summary,
      accounts: JSON.parse(row.accounts),
      cells: JSON.parse(row.cells),
      undoneAt: row.undone_at,
    }
  );
}

/** Claims a change for undoing; false when it was undone already. */
export function markUndone(id: string, fileId: string): boolean {
  return (
    getAccountDb().mutate(
      `UPDATE ai_changes SET undone_at = ?
       WHERE id = ? AND file_id = ? AND undone_at IS NULL`,
      [now(), id, fileId],
    ).changes > 0
  );
}

/** Undoing it failed after all. */
export function unmarkUndone(id: string, fileId: string) {
  getAccountDb().mutate(
    'UPDATE ai_changes SET undone_at = NULL WHERE id = ? AND file_id = ?',
    [id, fileId],
  );
}
