// GuapWise: which devices are signed in. A sign-in never runs out by itself,
// so people can see them all and end the ones they no longer want.
import { createHash } from 'node:crypto';

import type { Request } from 'express';

import { getAccountDb } from '#account-db';

const MAX_USER_AGENT = 400;
/** Every request would be too often to write down. */
const SEEN_EVERY_SECONDS = 5 * 60;

export type SignedInDevice = {
  /** Stands for the sign-in without giving it away. */
  id: string;
  userAgent: string | null;
  /** Epoch seconds; null: before the server kept this. */
  signedInAt: number | null;
  lastSeenAt: number | null;
  isCurrent: boolean;
};

function now() {
  return Math.floor(Date.now() / 1000);
}

function deviceId(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

/** Remembers that this sign-in was used just now, and from what. */
export function noteDevice(token: string, req: Request) {
  const db = getAccountDb();
  const time = now();
  const userAgent = req.headers['user-agent']?.slice(0, MAX_USER_AGENT) ?? null;
  const known: {
    user_agent: string | null;
    last_seen_at: number | null;
  } | null = db.first(
    'SELECT user_agent, last_seen_at FROM guapwise_devices WHERE token = ?',
    [token],
  );
  if (!known) {
    db.mutate(
      `INSERT INTO guapwise_devices
         (token, user_agent, signed_in_at, last_seen_at) VALUES (?, ?, ?, ?)`,
      [token, userAgent, time, time],
    );
  } else if (
    known.user_agent !== userAgent ||
    known.last_seen_at === null ||
    time - known.last_seen_at >= SEEN_EVERY_SECONDS
  ) {
    db.mutate(
      `UPDATE guapwise_devices SET user_agent = ?, last_seen_at = ?
       WHERE token = ?`,
      [userAgent, time, token],
    );
  }
}

type Session = { token: string; user_id: string };

export function listDevices(current: Session): SignedInDevice[] {
  const rows: Array<{
    token: string;
    user_agent: string | null;
    signed_in_at: number | null;
    last_seen_at: number | null;
  }> = getAccountDb().all(
    `SELECT s.token, d.user_agent, d.signed_in_at, d.last_seen_at
     FROM sessions s LEFT JOIN guapwise_devices d ON d.token = s.token
     WHERE s.user_id = ? AND (s.expires_at = -1 OR s.expires_at > ?)
     ORDER BY s.token = ? DESC, d.last_seen_at DESC, d.signed_in_at DESC`,
    [current.user_id, now(), current.token],
  );
  return rows.map(row => ({
    id: deviceId(row.token),
    userAgent: row.user_agent,
    signedInAt: row.signed_in_at,
    lastSeenAt: row.last_seen_at,
    isCurrent: row.token === current.token,
  }));
}

/** Ends one other sign-in of the same person; false if it is not there. */
export function signOutDevice(current: Session, id: string): boolean {
  const db = getAccountDb();
  const rows: Array<{ token: string }> = db.all(
    'SELECT token FROM sessions WHERE user_id = ? AND token <> ?',
    [current.user_id, current.token],
  );
  const token = rows.find(row => deviceId(row.token) === id)?.token;
  if (token === undefined) return false;
  db.mutate('DELETE FROM sessions WHERE token = ?', [token]);
  return true;
}

/** Ends every other sign-in of the same person. */
export function signOutOtherDevices(current: Session): number {
  return getAccountDb().mutate(
    'DELETE FROM sessions WHERE user_id = ? AND token <> ?',
    [current.user_id, current.token],
  ).changes;
}
