// GuapWise: fetches the logo of each linked bank once, through the user's
// own server, and keeps it with the budget.
import * as asyncStorage from '#platform/server/asyncStorage';
import * as connection from '#platform/server/connection';
import { logger } from '#platform/server/log';
import * as db from '#server/db';
import { isForecastActive } from '#server/forecast/guapwise-forecast';
import { runMutator } from '#server/mutators';
import { post } from '#server/post';
import { getOwnServer } from '#server/server-config';
import { bankLinkPrefKey, parseBankLink } from '#shared/guapwise-bank-link';
import { bankLogoPrefKey, readBankLogo } from '#shared/guapwise-bank-logo';

const TIMEOUT_MS = 30 * 1000;

async function readPref(id: string) {
  const row = await db.first<{ value: string | null }>(
    'SELECT value FROM preferences WHERE id = ?',
    [id],
  );
  return row?.value ?? null;
}

/** The linked banks whose logo is not here yet, each with its country. */
async function banksWithoutLogo() {
  const accounts = await db.all<{ id: string; bankName: string | null }>(
    `SELECT a.id, b.name AS bankName
     FROM accounts a LEFT JOIN banks b ON b.id = a.bank
     WHERE a.tombstone = 0 AND a.closed = 0 AND a.account_id IS NOT NULL
       AND a.account_sync_source = 'enableBanking'`,
  );
  const banks = new Map<string, { name: string; country: string | null }>();
  for (const account of accounts) {
    const link = parseBankLink(await readPref(bankLinkPrefKey(account.id)));
    const name = account.bankName ?? link?.institution;
    if (!name) continue;
    const key = bankLogoPrefKey(name);
    if (banks.has(key) || readBankLogo(await readPref(key))) continue;
    banks.set(key, { name, country: link?.country ?? null });
  }
  return banks;
}

/** Brings in the logos that are still missing. Says how many came. */
export async function fetchBankLogos(): Promise<number> {
  if (isForecastActive()) return 0;
  const token = await asyncStorage.getItem('user-token');
  const server = getOwnServer();
  if (!token || !server) return 0;

  let found = 0;
  for (const [key, bank] of await banksWithoutLogo()) {
    try {
      const answer = await post(
        server.ENABLEBANKING_SERVER + '/bank-logo',
        bank,
        { 'X-ACTUAL-TOKEN': token },
        TIMEOUT_MS,
      );
      const logo = readBankLogo(answer?.logo);
      if (!logo) continue;
      await runMutator(async () => {
        if (isForecastActive()) return;
        await db.update('preferences', { id: key, value: logo });
        found++;
      });
    } catch (error) {
      // Only a picture: the next opening tries again
      logger.log('Could not fetch a bank logo', error);
    }
  }
  if (found > 0) {
    connection.send('sync-event', {
      type: 'success',
      tables: ['preferences', 'prefs'],
      syncDisabled: false,
    });
  }
  return found;
}
