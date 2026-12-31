// GuapWise: unlinking an account also ends the permission at the bank, once
// nothing uses it any more. The sync server knows what else does.
import * as asyncStorage from '#platform/server/asyncStorage';
import * as connection from '#platform/server/connection';
import { logger } from '#platform/server/log';
import * as db from '#server/db';
import { isForecastActive } from '#server/forecast/guapwise-forecast';
import { post } from '#server/post';
import { getPrefs } from '#server/prefs';
import { getOwnServer } from '#server/server-config';
import type { BankAccessEvent } from '#types/server-events';

const TIMEOUT_MS = 40_000;

/** How the sync server tells this budget from others using the same bank. */
export function askingBudget(): { budgetId?: string; localBudgetId?: string } {
  const { id, cloudFileId } = getPrefs() ?? {};
  if (!id) return {};
  return cloudFileId
    ? { budgetId: cloudFileId, localBudgetId: id }
    : { budgetId: id };
}

async function release(externalId: string, isReplaced: boolean) {
  const token = await asyncStorage.getItem('user-token');
  const server = getOwnServer();
  const budget = askingBudget();
  if (!token || !server || !budget.budgetId) return null;

  const linked = await db.all<{ account_id: string }>(
    `SELECT DISTINCT account_id FROM accounts
     WHERE tombstone = 0 AND account_id IS NOT NULL
       AND account_sync_source = 'enableBanking'`,
  );
  const answer = await post(
    server.ENABLEBANKING_SERVER + '/release-account',
    {
      accountId: externalId,
      stillLinked: linked.map(account => account.account_id),
      isReplaced,
      ...budget,
    },
    { 'X-ACTUAL-TOKEN': token },
    TIMEOUT_MS,
  );
  return answer?.result as BankAccessEvent['result'] | undefined;
}

/**
 * Tells the server that this budget let go of a bank account. Runs on the
 * side: the account is unlinked here whether or not the bank answers.
 */
export async function releaseBankAccess({
  externalId,
  bank,
  validUntil,
  isReplaced = false,
}: {
  /** The bank's id for the account, as it was linked. */
  externalId: string;
  bank: string | null;
  validUntil: string | null;
  /** Linked again with a new approval: nothing to end or to say. */
  isReplaced?: boolean;
}) {
  // Only the forecast's copy was unlinked; the real budget still syncs
  if (isForecastActive()) return;

  let result: BankAccessEvent['result'] | undefined | null;
  try {
    result = await release(externalId, isReplaced);
  } catch (error) {
    logger.log('Could not end the bank permission', error);
    result = 'failed';
  }
  if (!isReplaced) {
    connection.send('guapwise-bank-access', {
      result: result ?? 'failed',
      bank,
      validUntil,
    });
  }
}
