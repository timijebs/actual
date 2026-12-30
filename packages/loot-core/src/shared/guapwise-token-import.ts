// GuapWise: bringing a budget over from the old app with a personal access
// token, instead of exporting a file by hand. These are the plain rules:
// cleaning up the pasted token, reading the list of budgets, and turning
// what the old app answers into something the person can act on.

/** The old app's address; the only place a token is ever sent besides a user's own server. */
export const OLD_APP_API = 'https://api.ynab.com/v1';

export type PlanChoice = {
  id: string;
  name: string;
  /** ISO time of the last change, when the old app says. */
  lastModified: string | null;
};

export type TokenImportProblem =
  /** The token was not accepted (wrong, copied half, or revoked). */
  | 'bad-token'
  /** Too many requests in the last hour. */
  | 'rate-limit'
  /** The browser could not reach the old app, and no server could help. */
  | 'blocked'
  /** The old app is having a problem. */
  | 'unavailable'
  /** The token works but the account has no budgets. */
  | 'no-plans'
  | 'unknown';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isPlanId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

/**
 * People paste with spaces, new lines, quotes, or the word "Bearer" in
 * front. Anything left that is not a token's letters, digits, dashes and
 * underscores means it is not a token.
 */
export function cleanToken(raw: string): string | null {
  const token = raw
    .trim()
    .replace(/^bearer\s+/i, '')
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();
  return /^[A-Za-z0-9_-]{20,200}$/.test(token) ? token : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Reads the list of budgets, whether the old app calls them plans or budgets. */
export function readPlanList(body: unknown): PlanChoice[] {
  const data = isRecord(body) ? body.data : null;
  const list = isRecord(data) ? (data.plans ?? data.budgets) : null;
  if (!Array.isArray(list)) return [];
  return list.flatMap((item: unknown) => {
    if (
      !isRecord(item) ||
      !isPlanId(item.id) ||
      typeof item.name !== 'string'
    ) {
      return [];
    }
    return [
      {
        id: item.id,
        name: item.name,
        lastModified:
          typeof item.last_modified_on === 'string'
            ? item.last_modified_on
            : null,
      },
    ];
  });
}

export function problemForStatus(status: number): TokenImportProblem {
  if (status === 401 || status === 403) return 'bad-token';
  if (status === 429) return 'rate-limit';
  if (status >= 500) return 'unavailable';
  return 'unknown';
}

/** Newest change first, so the budget in use is the one on top. */
export function sortPlans(plans: PlanChoice[]): PlanChoice[] {
  return [...plans].sort((a, b) =>
    (b.lastModified ?? '').localeCompare(a.lastModified ?? ''),
  );
}

/** What the old app's answer for one budget needs to hold to be worth importing. */
export function looksLikeFullPlan(body: unknown): boolean {
  const data = isRecord(body) ? body.data : null;
  const plan = isRecord(data) ? (data.plan ?? data.budget) : null;
  return (
    isRecord(plan) &&
    Array.isArray(plan.accounts) &&
    Array.isArray(plan.transactions) &&
    Array.isArray(plan.months)
  );
}
