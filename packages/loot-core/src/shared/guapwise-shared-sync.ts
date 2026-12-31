// GuapWise: one budget on all of a person's devices, through the server that
// everybody shares. Signing in takes an email address and a code; there is no
// password to forget.

/** How a shared server says that it is one, and whether it has room. */
export type SharedServerInfo = {
  /** Whether new people can still join. */
  isOpen: boolean;
  /** Whether new people need an invitation code. */
  needsInvite: boolean;
};

export type SyncProblem =
  | 'invalid-email'
  | 'too-many-codes'
  | 'too-many-requests'
  | 'mail-failed'
  | 'wrong-code'
  | 'code-expired'
  | 'invite-needed'
  | 'no-places'
  | 'too-many-budgets'
  | 'storage-full'
  | 'signed-out'
  | 'offline'
  | 'forecast'
  | 'failed';

const KNOWN: ReadonlySet<string> = new Set<SyncProblem>([
  'invalid-email',
  'too-many-codes',
  'too-many-requests',
  'mail-failed',
  'wrong-code',
  'code-expired',
  'invite-needed',
  'no-places',
  'too-many-budgets',
  'storage-full',
  'signed-out',
  'offline',
  'forecast',
  'failed',
]);

/** What went wrong, from whatever the server or the network said. */
export function syncProblem(reason: unknown): SyncProblem {
  if (typeof reason !== 'string') return 'failed';
  if (KNOWN.has(reason)) return reason as SyncProblem;
  switch (reason) {
    case 'network':
    case 'network-failure':
      return 'offline';
    case 'unauthorized':
    case 'token-expired':
      return 'signed-out';
    default:
      return 'failed';
  }
}

/** The digits of a code, however it was pasted: "1234 5678" or "1234-5678". */
export function cleanCode(typed: string): string {
  return typed.replace(/\D/g, '');
}

export const CODE_LENGTH = 8;
