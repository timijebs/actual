// GuapWise: ends the permission at the bank once nothing uses it any more.
//
// One approval at the bank (a session at Enable Banking) covers one or more
// accounts, and the same link can be in several budgets: a test budget, or a
// new budget that took over the links of an old one. So the server remembers
// which accounts came with which approval and which budgets ask for them, and
// only ends an approval when no budget asks for any of its accounts.
import createDebug from 'debug';

import { getAccountDb } from '#account-db';

import { enableBankingService } from './services/enablebanking-service';
import type { EnableBankingSession } from './services/enablebanking-service';
import { EnableBankingError } from './utils/errors';

const debug = createDebug('actual:enable-banking:access');
const debugSensitive = createDebug('actual-sensitive:enable-banking');

/**
 * - ended: the bank link is over, at Enable Banking too.
 * - in-use: another linked account still needs it.
 * - unknown: approved before the server kept track.
 * - failed: Enable Banking could not be reached or said no.
 */
export type BankAccessResult = 'ended' | 'in-use' | 'unknown' | 'failed';

const MAX_ID = 200;

export function isId(value: unknown): value is string {
  return typeof value === 'string' && value !== '' && value.length <= MAX_ID;
}

function now() {
  return Math.floor(Date.now() / 1000);
}

/** Called when the person approved a bank. */
export function rememberBankSession(session: EnableBankingSession) {
  const db = getAccountDb();
  const until = Date.parse(session.access?.valid_until ?? '');
  const validUntil = Number.isNaN(until) ? null : Math.floor(until / 1000);
  const bank = `${session.aspsp?.name ?? ''}/${session.aspsp?.country ?? ''}`;
  db.transaction(() => {
    // Enable Banking ended these itself
    db.mutate('DELETE FROM guapwise_bank_sessions WHERE valid_until < ?', [
      now(),
    ]);
    db.mutate(
      `DELETE FROM guapwise_bank_uses WHERE account_uid NOT IN
         (SELECT account_uid FROM guapwise_bank_sessions)`,
    );
    for (const { uid } of session.accounts) {
      db.mutate(
        `INSERT OR REPLACE INTO guapwise_bank_sessions
           (session_id, account_uid, bank, valid_until) VALUES (?, ?, ?, ?)`,
        [session.session_id, uid, bank, validUntil],
      );
    }
  });
}

/** A budget that is on the server, or on one device only. */
export type AskingBudget = {
  budgetId: string;
  /** What it was called on this device before it went on the server. */
  localBudgetId?: string;
};

export function readBudget(
  budgetId: unknown,
  localBudgetId: unknown,
): AskingBudget | null {
  if (!isId(budgetId)) return null;
  return isId(localBudgetId) ? { budgetId, localBudgetId } : { budgetId };
}

function dropUse(
  accountUid: string,
  { budgetId, localBudgetId }: AskingBudget,
) {
  getAccountDb().mutate(
    'DELETE FROM guapwise_bank_uses WHERE account_uid = ? AND budget_id IN (?, ?)',
    [accountUid, budgetId, localBudgetId ?? budgetId],
  );
}

/** Called whenever a budget asks for an account's transactions. */
export function noteBankUse(accountUid: string, budget: AskingBudget) {
  const db = getAccountDb();
  const known = db.mutate(
    'UPDATE guapwise_bank_sessions SET was_used = 1 WHERE account_uid = ?',
    [accountUid],
  );
  if (known.changes === 0) return;
  dropUse(accountUid, budget);
  db.mutate(
    `INSERT INTO guapwise_bank_uses (account_uid, budget_id, last_used_at)
     VALUES (?, ?, ?)`,
    [accountUid, budget.budgetId, now()],
  );
}

/** Enable Banking says the link is not there any more. */
function isGone(error: unknown) {
  return (
    error instanceof EnableBankingError &&
    (error.error_code === 'NOT_FOUND' ||
      (error.error_code === 'INVALID_ACCESS_TOKEN' &&
        /session/i.test(error.message)))
  );
}

function isInUse(sessionId: string) {
  // A budget deleted from the server does not hold on to a bank
  return !!getAccountDb().first(
    `SELECT u.account_uid FROM guapwise_bank_sessions s
     JOIN guapwise_bank_uses u ON u.account_uid = s.account_uid
     LEFT JOIN files f ON f.id = u.budget_id
     WHERE s.session_id = ? AND ifnull(f.deleted, 0) = 0`,
    [sessionId],
  );
}

async function endSession(sessionId: string): Promise<boolean> {
  try {
    await enableBankingService.deleteSession(sessionId);
  } catch (error) {
    if (!isGone(error)) {
      debug('Could not end a bank link');
      debugSensitive('Could not end bank link %s: %O', sessionId, error);
      return false;
    }
  }
  const db = getAccountDb();
  db.transaction(() => {
    db.mutate('DELETE FROM guapwise_bank_sessions WHERE session_id = ?', [
      sessionId,
    ]);
    db.mutate(
      `DELETE FROM guapwise_bank_uses WHERE account_uid NOT IN
         (SELECT account_uid FROM guapwise_bank_sessions)`,
    );
  });
  return true;
}

/** A budget stopped using `accountUid`; `stillLinked` are its other links. */
export async function releaseBankAccount({
  accountUid,
  budget,
  stillLinked,
  isReplaced,
}: {
  accountUid: string;
  budget: AskingBudget;
  stillLinked: string[];
  /** The account was linked anew: only forget the old link. */
  isReplaced: boolean;
}): Promise<BankAccessResult> {
  const db = getAccountDb();
  dropUse(accountUid, budget);
  for (const uid of stillLinked) noteBankUse(uid, budget);
  if (isReplaced) return 'in-use';

  const sessions: Array<{ session_id: string; bank: string }> = db.all(
    `SELECT session_id, bank FROM guapwise_bank_sessions
     WHERE account_uid = ?`,
    [accountUid],
  );
  if (sessions.length === 0) return 'unknown';
  if (sessions.some(({ session_id: id }) => isInUse(id))) return 'in-use';

  for (const { session_id: id } of sessions) {
    if (!(await endSession(id))) return 'failed';
  }
  // Approving a bank again leaves the earlier approval behind. End that too,
  // but not one that was only just given and is waiting to be used.
  const leftOver: Array<{ session_id: string }> = db.all(
    `SELECT session_id FROM guapwise_bank_sessions
     WHERE bank = ? GROUP BY session_id HAVING max(was_used) = 1`,
    [sessions[0].bank],
  );
  for (const { session_id: id } of leftOver) {
    if (!isInUse(id)) await endSession(id);
  }
  return 'ended';
}
