// GuapWise: tables that sit next to the server's own. They are made here
// instead of in migrations/, because a server refuses to start when it finds
// a migration it does not know, and "Go live" can go back to an older version.
import { getAccountDb } from './account-db';

const TABLES = `
  CREATE TABLE guapwise_devices (
    token TEXT PRIMARY KEY NOT NULL
      REFERENCES sessions(token) ON DELETE CASCADE,
    user_agent TEXT,
    signed_in_at INTEGER,
    last_seen_at INTEGER
  );
  CREATE TABLE guapwise_bank_sessions (
    session_id TEXT NOT NULL,
    account_uid TEXT NOT NULL,
    bank TEXT NOT NULL,
    valid_until INTEGER,
    was_used INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (session_id, account_uid)
  );
  CREATE INDEX guapwise_bank_sessions_uid
    ON guapwise_bank_sessions (account_uid);
  CREATE TABLE guapwise_bank_uses (
    account_uid TEXT NOT NULL,
    budget_id TEXT NOT NULL,
    last_used_at INTEGER NOT NULL,
    PRIMARY KEY (account_uid, budget_id)
  );
`;

// Sign-in codes of a shared server (src/shared-server)
const SHARED_TABLES = `
  CREATE TABLE IF NOT EXISTS guapwise_sign_in_codes (
    ticket_hash TEXT PRIMARY KEY NOT NULL,
    email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    tries INTEGER NOT NULL DEFAULT 0,
    is_used INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS guapwise_sign_in_codes_email
    ON guapwise_sign_in_codes (email, created_at);
`;

export function createGuapwiseTables() {
  const db = getAccountDb();
  db.exec(SHARED_TABLES);
  if (
    db.first(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'guapwise_devices'",
    )
  ) {
    return;
  }
  db.transaction(() => {
    db.exec(TABLES);
    // Signed in before this was kept: known, but not since when
    db.mutate(
      'INSERT INTO guapwise_devices (token) SELECT token FROM sessions',
    );
  });
}

export function dropGuapwiseTables() {
  getAccountDb().exec(`
    DROP TABLE IF EXISTS guapwise_sign_in_codes;
    DROP TABLE IF EXISTS guapwise_devices;
    DROP TABLE IF EXISTS guapwise_bank_sessions;
    DROP TABLE IF EXISTS guapwise_bank_uses;
  `);
}
