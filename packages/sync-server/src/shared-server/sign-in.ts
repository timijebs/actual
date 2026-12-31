// Signing in to a shared server: an email address, then the code sent to it.
// There is no password, so there is none to forget, reuse or steal, and
// getting back in is the same as getting in.
import {
  createHash,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';

import { v4 as uuidv4 } from 'uuid';

import { getAccountDb } from '#account-db';
import { config } from '#load-config';
import { TOKEN_EXPIRATION_NEVER } from '#util/validate-user';

import { codeMail, noPlaceMail, sendMail } from './mail';

const CODE_MINUTES = 15;
const MAX_TRIES = 5;
/** Codes one address can get: enough for a slow mailbox, not for guessing. */
const MAX_PER_QUARTER = 4;
const MAX_PER_DAY = 10;
/**
 * The mail service takes 100 a day. Addresses without an account get part of
 * them, so that strangers can't use them all up and lock everybody out.
 */
const MAX_UNKNOWN_PER_DAY = 40;

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

const EMAIL =
  /^[^\s@<>"(),:;[\]\\]+@[^\s@<>"(),:;[\]\\]+\.[^\s@<>"(),:;[\]\\.]{2,}$/;

export type SignInProblem =
  | 'invalid-email'
  | 'too-many-codes'
  | 'mail-failed'
  | 'wrong-code'
  | 'code-expired'
  | 'invite-needed'
  | 'no-places';

function now() {
  return Math.floor(Date.now() / 1000);
}

function hash(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function isSame(a: string, b: string) {
  return timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));
}

export function cleanEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL.test(email) ? email : null;
}

function findUser(email: string): { id: string; enabled: number } | null {
  return getAccountDb().first(
    'SELECT id, enabled FROM users WHERE user_name = ?',
    [email],
  );
}

function countSince(where: string, params: unknown[]): number {
  return getAccountDb().first(
    `SELECT COUNT(*) AS n FROM guapwise_sign_in_codes WHERE ${where}`,
    params,
  ).n;
}

/** What anyone may know before signing in. */
export function placesLeft() {
  const { n } = getAccountDb().first('SELECT COUNT(*) AS n FROM users');
  return {
    isOpen: n < config.get('shared.places'),
    needsInvite: config.get('shared.invite') !== '',
  };
}

/** Sends a code. The ticket stays on the device that asked for it. */
export async function sendCode(
  rawEmail: unknown,
): Promise<{ ticket: string } | { problem: SignInProblem }> {
  const email = cleanEmail(rawEmail);
  if (!email) return { problem: 'invalid-email' };

  const db = getAccountDb();
  const time = now();
  db.mutate('DELETE FROM guapwise_sign_in_codes WHERE created_at < ?', [
    time - DAY,
  ]);
  if (
    countSince('email = ? AND created_at > ?', [
      email,
      time - CODE_MINUTES * MINUTE,
    ]) >= MAX_PER_QUARTER ||
    countSince('email = ?', [email]) >= MAX_PER_DAY
  ) {
    return { problem: 'too-many-codes' };
  }

  const user = findUser(email);
  const ticket = randomBytes(32).toString('base64url');
  const code = String(randomInt(0, 100_000_000)).padStart(8, '0');
  const isKnown = Boolean(user);
  const isTooMany =
    !isKnown &&
    countSince('email NOT IN (SELECT user_name FROM users)', []) >=
      MAX_UNKNOWN_PER_DAY;

  db.mutate(
    `INSERT INTO guapwise_sign_in_codes
       (ticket_hash, email, code_hash, created_at) VALUES (?, ?, ?, ?)`,
    [hash(ticket), email, hash(ticket + code), time],
  );

  // The answer is the same for an address with and without an account, so
  // that nobody can find out who uses GuapWise
  if (isTooMany) {
    console.log('Too many codes for new addresses today: no email sent');
    return { ticket };
  }
  const isSent = await sendMail(
    isKnown || placesLeft().isOpen
      ? codeMail(email, `${code.slice(0, 4)} ${code.slice(4)}`, CODE_MINUTES)
      : noPlaceMail(email),
  );
  if (!isSent) {
    db.mutate('DELETE FROM guapwise_sign_in_codes WHERE ticket_hash = ?', [
      hash(ticket),
    ]);
    return { problem: 'mail-failed' };
  }
  return { ticket };
}

export function signInWithCode({
  ticket,
  code,
  invite,
}: {
  ticket?: unknown;
  code?: unknown;
  invite?: unknown;
}): { token: string; isNew: boolean } | { problem: SignInProblem } {
  if (typeof ticket !== 'string' || typeof code !== 'string') {
    return { problem: 'wrong-code' };
  }
  const db = getAccountDb();
  const ticketHash = hash(ticket);
  const digits = code.replace(/\D/g, '');

  return db.transaction(() => {
    const row: {
      email: string;
      code_hash: string;
      tries: number;
      is_used: number;
      created_at: number;
    } | null = db.first(
      'SELECT * FROM guapwise_sign_in_codes WHERE ticket_hash = ?',
      [ticketHash],
    );
    if (
      !row ||
      row.is_used ||
      row.tries >= MAX_TRIES ||
      now() - row.created_at > CODE_MINUTES * MINUTE
    ) {
      return { problem: 'code-expired' as const };
    }
    const addTry = () =>
      db.mutate(
        'UPDATE guapwise_sign_in_codes SET tries = tries + 1 WHERE ticket_hash = ?',
        [ticketHash],
      );
    if (!isSame(row.code_hash, hash(ticket + digits))) {
      addTry();
      return { problem: 'wrong-code' as const };
    }

    let user = findUser(row.email);
    const isNew = !user;
    if (!user) {
      const { isOpen, needsInvite } = placesLeft();
      if (!isOpen) return { problem: 'no-places' as const };
      if (
        needsInvite &&
        !(
          typeof invite === 'string' &&
          isSame(
            invite.trim().toLowerCase(),
            config.get('shared.invite').trim().toLowerCase(),
          )
        )
      ) {
        // Asked for after the code, which stays good for the next try.
        // Guessing it counts as a try.
        if (invite) addTry();
        return { problem: 'invite-needed' as const };
      }
      user = { id: uuidv4(), enabled: 1 };
      // Never an admin: nobody has rights over someone else here
      db.mutate(
        `INSERT INTO users (id, user_name, display_name, enabled, owner, role)
         VALUES (?, ?, '', 1, 0, 'BASIC')`,
        [user.id, row.email],
      );
    }
    db.mutate(
      'UPDATE guapwise_sign_in_codes SET is_used = 1 WHERE ticket_hash = ?',
      [ticketHash],
    );
    if (!user.enabled) return { problem: 'no-places' as const };

    const token = randomBytes(32).toString('base64url');
    db.mutate(
      `INSERT INTO sessions (token, expires_at, user_id, auth_method)
       VALUES (?, ?, ?, 'email')`,
      [token, TOKEN_EXPIRATION_NEVER, user.id],
    );
    return { token, isNew };
  });
}
