// GuapWise: refunds.
//
// A purchase can be marked as "refund due": GuapWise then watches for the
// money coming back, suggests the inflow that looks like it, and links the
// two. The refund lands in the purchase's category, so the category gets
// back what it spent. What's expected lives in the synced pref
// `guapwise-refund-<purchaseId>`; a short mark at the start of each
// transaction's note ("Refund due", "Refunded", "Refund") shows the state as
// a badge on every transaction screen.

export const REFUND_PREF = 'guapwise-refund-';

/** What GuapWise keeps about a purchase it expects money back for. */
export type RefundRecord = {
  version: 1;
  /** What's expected back, in cents (positive). */
  amount: number;
  /** The inflows linked as refunds for this purchase. */
  refundIds: string[];
  /**
   * Marked as due by the user. A purchase only tracked because a refund was
   * linked to it stops being tracked when that link is undone.
   */
  isExpected: boolean;
};

export type RefundMark = 'due' | 'part' | 'done' | 'refund';

const MARK_TEXT: Record<RefundMark, string> = {
  due: 'Refund due',
  part: 'Part refunded',
  done: 'Refunded',
  refund: 'Refund',
};

const MARK = /^(Refund due|Part refunded|Refunded|Refund)(?:\s*·\s*|$)/;

export function readRefundRecord(
  value: string | null | undefined,
): RefundRecord | null {
  if (!value) {
    return null;
  }
  try {
    const record = JSON.parse(value) as Partial<RefundRecord>;
    if (
      typeof record.amount !== 'number' ||
      record.amount <= 0 ||
      !Array.isArray(record.refundIds)
    ) {
      return null;
    }
    return {
      version: 1,
      amount: record.amount,
      refundIds: record.refundIds.filter(
        (id): id is string => typeof id === 'string',
      ),
      isExpected: record.isExpected === true,
    };
  } catch {
    return null;
  }
}

/** The refund part at the start of a note, and the rest of the note. */
export function splitRefundMark(notes: string | null | undefined) {
  const text = notes ?? '';
  const match = MARK.exec(text);
  if (!match) {
    return null;
  }
  const mark = (Object.keys(MARK_TEXT) as RefundMark[]).find(
    key => MARK_TEXT[key] === match[1],
  ) as RefundMark;
  return { mark, text: match[1], rest: text.slice(match[0].length) };
}

/** A note with its refund mark set to `mark`, or taken off for null. */
export function withRefundMark(
  notes: string | null | undefined,
  mark: RefundMark | null,
): string | null {
  const rest = (splitRefundMark(notes)?.rest ?? notes ?? '').trim();
  if (!mark) {
    return rest.length > 0 ? rest : null;
  }
  return rest.length > 0 ? `${MARK_TEXT[mark]} · ${rest}` : MARK_TEXT[mark];
}

/** The mark a purchase gets for what's come back so far. */
export function purchaseMark(expected: number, refunded: number): RefundMark {
  if (refunded <= 0) {
    return 'due';
  }
  return refunded >= expected ? 'done' : 'part';
}

/** A note without one tag (such as an old "#green" flag), tidied. */
export function withoutTag(notes: string | null | undefined, tag: string) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rest = (notes ?? '')
    .replace(new RegExp(`(^|\\s)#${escaped}(?=\\s|$)`, 'g'), ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return rest.length > 0 ? rest : null;
}

/** The tags (#word) in a note. */
export function tagsIn(notes: string | null | undefined): string[] {
  return [...(notes ?? '').matchAll(/(?:^|\s)#([^\s#]+)/g)].map(m => m[1]);
}

// Words banks put on money coming back, in English and French
// (e.g. LCL's "CARTE ANNUL./REGUL.", "REMBOURSEMENT", "AVOIR").
const REFUND_WORDS =
  /refund|reimburs|return|reversal|annul|regul|rembours|avoir|retour/i;

export function looksLikeRefund(text: string | null | undefined) {
  return !!text && REFUND_WORDS.test(text);
}

// Words too common on bank lines to tell two shops apart.
const COMMON_WORDS = new Set([
  'carte',
  'card',
  'payment',
  'paiement',
  'prlv',
  'virement',
  'sepa',
  'from',
  'refund',
  'annul',
  'regul',
  'credit',
  'debit',
  'achat',
  'avoir',
  'remboursement',
  'retour',
  'return',
  'iban',
  'transfer',
]);

function distinctiveWords(text: string | null | undefined) {
  return new Set(
    (text ?? '')
      .toLowerCase()
      .split(/[^\p{L}]+/u)
      .filter(word => word.length >= 4 && !COMMON_WORDS.has(word)),
  );
}

/** Two bank lines name the same shop (e.g. "CB ZALANDO" and "Zalando"). */
export function namesMatch(
  a: Array<string | null | undefined>,
  b: Array<string | null | undefined>,
) {
  const words = new Set(a.flatMap(text => [...distinctiveWords(text)]));
  return b.some(text => [...distinctiveWords(text)].some(w => words.has(w)));
}

export type RefundCandidateFacts = {
  /** What's still expected back. */
  left: number;
  amount: number;
  isSameAccount: boolean;
  isSamePayee: boolean;
  isSameCategory: boolean;
  isUncategorized: boolean;
  /** The bank's words for the inflow look like money coming back. */
  hasRefundWords: boolean;
  daysAfter: number;
};

/**
 * How much an inflow looks like the refund for a purchase. Zero means it
 * isn't one; higher is more likely.
 */
export function refundScore(facts: RefundCandidateFacts): number {
  if (facts.amount <= 0 || facts.amount > facts.left || facts.daysAfter < 0) {
    return 0;
  }
  const isExact = facts.amount === facts.left;
  // A part refund needs the shop's name, or the bank's refund wording on
  // the same account; otherwise any small payment in would look like one.
  if (
    !isExact &&
    !facts.isSamePayee &&
    !(facts.hasRefundWords && facts.isSameAccount)
  ) {
    return 0;
  }
  let score = isExact ? 3 : 0;
  if (facts.isSameAccount) score += 2;
  if (facts.isSamePayee) score += 2;
  if (facts.hasRefundWords) score += 2;
  if (facts.isSameCategory) score += 1;
  if (facts.isUncategorized) score += 1;
  return score >= 3 ? score : 0;
}
