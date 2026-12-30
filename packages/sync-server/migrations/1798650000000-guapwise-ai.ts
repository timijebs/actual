import { getAccountDb } from '../src/account-db';

// GuapWise: "Connect your AI" (src/app-ai)
export async function up() {
  getAccountDb().exec(`
    CREATE TABLE ai_clients (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      redirect_uris TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      last_used_at INTEGER
    );
    CREATE TABLE ai_grants (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      file_id TEXT NOT NULL,
      client_id TEXT NOT NULL,
      client_name TEXT NOT NULL,
      client_host TEXT NOT NULL,
      permission TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      last_used_at INTEGER
    );
    CREATE INDEX ai_grants_file_id ON ai_grants (file_id);
    CREATE TABLE ai_tokens (
      hash TEXT PRIMARY KEY NOT NULL,
      grant_id TEXT NOT NULL REFERENCES ai_grants(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      replaced_at INTEGER
    );
    CREATE INDEX ai_tokens_grant_id ON ai_tokens (grant_id);
    CREATE TABLE ai_settings (
      file_id TEXT PRIMARY KEY NOT NULL,
      hidden_accounts TEXT NOT NULL,
      rules TEXT NOT NULL
    );
    CREATE TABLE ai_changes (
      id TEXT PRIMARY KEY NOT NULL,
      file_id TEXT NOT NULL,
      client_name TEXT NOT NULL,
      summary TEXT NOT NULL,
      accounts TEXT NOT NULL,
      cells TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      undone_at INTEGER
    );
    CREATE INDEX ai_changes_file_id ON ai_changes (file_id, created_at);
  `);
}

export async function down() {
  getAccountDb().exec(`
    DROP TABLE ai_changes;
    DROP TABLE ai_settings;
    DROP TABLE ai_tokens;
    DROP TABLE ai_grants;
    DROP TABLE ai_clients;
    DELETE FROM server_prefs WHERE key = 'guapwise-ai-enabled';
  `);
}
