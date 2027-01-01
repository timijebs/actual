/**
 * GuapWise: how entries the bank brings in are recognised. Pure functions:
 * reading bank names ("CARTE 02/07/26 AUCHAN 1503 CB*9846" is Auchan),
 * guessing the payee and category from what was chosen before, spotting the
 * two halves of a transfer between your own accounts, and finding the bill a
 * payment belongs to. Everything stays on the device.
 */

/** Words banks put around the name of a shop or person. */
const NOISE = new Set(
  (
    'carte cb card achat purchase paiement payment paid prlv prelevement ' +
    'direct debit sepa vir virement virt inst instantane transfer transfert ' +
    'ech echeance ref rum iban bic motif mandat facture ' +
    'de du des la le les et a au aux the of to from by for sent via ' +
    'top up topup sumup zettle checkout www http https com net org bill ' +
    'sarl sas sasu sa sci eurl snc gmbh inc ltd llc plc bv ' +
    'fr fra france annul regul'
  ).split(' '),
);

/** Two names that differ by one of these are not the same purchase. */
export const TELLING_WORDS: ReadonlySet<string> = new Set(
  'eats prime music tv video cloud pay play store plus premium pro gold credit'.split(
    ' ',
  ),
);

function plain(text: string) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function readBankName(name: string | null | undefined) {
  if (!name) return { letters: [], telling: [] };
  // What follows a comma, a backslash or an IBAN is a reference or a town.
  // Card payments read "CARTE 123 CB SHOP 29/11/26 CARD HOLDER": the shop
  // comes before the date, unless the date comes first.
  const parts = plain(name)
    .split(/,|\\|\biban\b|\bref\b|\b\d{2}\/\d{2}(?:\/\d{2,4})?\b/)
    .map(part => {
      // Card endings and shop numbers change from one purchase to the next
      const letters = part
        .split(/[^a-z0-9]+/)
        .filter(
          word => /[a-z]/.test(word) && (word.match(/\d/g)?.length ?? 0) < 3,
        );
      const telling = letters.filter(
        word => word.length > 1 && !NOISE.has(word),
      );
      // "PAYPAL *SHOP" is the shop
      const shop = telling.filter(word => word !== 'paypal');
      return { letters, telling: shop.length > 0 ? shop : telling };
    });
  return (
    parts.find(part => part.telling.length > 0) ??
    parts.find(part => part.letters.length > 0) ?? { letters: [], telling: [] }
  );
}

/** The words of a bank's text that say who was paid. */
export function bankNameWords(name: string | null | undefined): string[] {
  const { letters, telling } = readBankName(name);
  return telling.length > 0 ? telling : letters;
}

const DATE = /\b\d{2}\/\d{2}\b/;

/**
 * A readable name for someone new: "Inconnu Shop" for "CB INCONNU SHOP
 * 27/12/26". A text without bank codes is a name already and stays as it is.
 * The bank's own text is kept with the entry either way.
 */
export function tidyPayeeName(name: string): string {
  const { telling } = readBankName(name);
  const isCoded =
    /\d|\*|\\/.test(name) ||
    plain(name)
      .split(/[^a-z0-9]+/)
      .some(word => /^(carte|cb|vir|virement|prlv|sepa|payment)$/.test(word));
  if (!isCoded || telling.join('').length < 3) return name;
  return telling
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** The same for every entry of one shop, whatever the date or card. */
export function bankNameKey(name: string | null | undefined): string {
  return bankNameWords(name).join(' ');
}

/**
 * Whether the bank's text contains a payee's name as whole words. Banks cut
 * long names off, so the last word may be shortened ("bordi" for "bording").
 */
export function containsName(bank: string[], payee: string[]) {
  if (payee.length === 0 || payee.join('').length < 4) return false;
  for (let start = 0; start + payee.length <= bank.length; start++) {
    const fits = payee.every((word, index) => {
      const bankWord = bank[start + index];
      const isCut =
        index === payee.length - 1 &&
        start + index === bank.length - 1 &&
        bankWord.length >= 4 &&
        word.startsWith(bankWord);
      return bankWord === word || isCut;
    });
    if (!fits) continue;
    const rest = bank.filter(
      (_, index) => index < start || index >= start + payee.length,
    );
    return !rest.some(word => TELLING_WORDS.has(word));
  }
  return false;
}

/** Whether two texts name the same shop, whichever is the longer one. */
export function isSameName(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const wordsA = bankNameWords(a);
  const wordsB = bankNameWords(b);
  return containsName(wordsA, wordsB) || containsName(wordsB, wordsA);
}

/** An earlier entry, with what the user (or a rule) made of it. */
export type PastEntry = {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  account: string;
  amount: number;
  payee: string | null;
  payeeName: string | null;
  /** The bank's own text, when the bank brought the entry in. */
  bankName: string | null;
  category: string | null;
  schedule: string | null;
  /** The other account, for one half of a transfer. */
  transferAccount: string | null;
};

function isSameDirection(a: number, b: number) {
  return a < 0 === b < 0;
}

/**
 * The payee for a new bank entry: the one chosen last time for the same bank
 * text, else a known payee whose name is in that text. `past` is newest
 * first. Null leaves the bank's text as the name.
 */
export function guessPayee(
  bankName: string,
  amount: number,
  past: PastEntry[],
): string | null {
  const key = bankNameKey(bankName);
  if (!key) return null;

  // A name with a date in it was never chosen: it is an old bank text
  const isName = (entry: PastEntry) =>
    entry.payee != null &&
    entry.transferAccount == null &&
    !DATE.test(entry.payeeName ?? '');
  const last = past.find(
    entry =>
      isName(entry) &&
      isSameDirection(entry.amount, amount) &&
      bankNameKey(entry.bankName) === key,
  );
  if (last) return last.payee;

  const words = bankNameWords(bankName);
  let best: { payee: string; length: number } | null = null;
  const seen = new Set<string>();
  for (const entry of past) {
    if (entry.payee == null || !isName(entry)) continue;
    if (seen.has(entry.payee)) continue;
    seen.add(entry.payee);
    const name = bankNameWords(entry.payeeName);
    const length = name.join('').length;
    // The longest name wins: "Uber Eats" before "Uber"
    if ((best == null || length > best.length) && containsName(words, name)) {
      best = { payee: entry.payee, length };
    }
  }
  return best?.payee ?? null;
}

/**
 * The account that entries with this bank text always went to, for transfers
 * to an account no bank reports on. Asks for two in a row, because it adds
 * the other half.
 */
export function guessTransferAccount(
  bankName: string,
  amount: number,
  past: PastEntry[],
): string | null {
  const key = bankNameKey(bankName);
  if (!key) return null;
  const [last, before] = past.filter(
    entry =>
      isSameDirection(entry.amount, amount) &&
      bankNameKey(entry.bankName) === key,
  );
  return last?.transferAccount != null &&
    last.transferAccount === before?.transferAccount
    ? last.transferAccount
    : null;
}

const RECENT = 8;

/**
 * The category for a new entry, from the latest entries of the same payee or
 * bank text. An amount that comes back (a subscription) decides first, then
 * what the last two agree on, then a clear majority. Null when the past is
 * mixed: better uncategorised than wrong.
 */
export function guessCategory(
  entry: Pick<PastEntry, 'payee' | 'bankName' | 'amount'>,
  past: PastEntry[],
): string | null {
  const key = bankNameKey(entry.bankName);
  const recent = past
    .filter(
      other =>
        other.category != null &&
        other.transferAccount == null &&
        isSameDirection(other.amount, entry.amount) &&
        ((entry.payee != null && other.payee === entry.payee) ||
          (key !== '' && bankNameKey(other.bankName) === key)),
    )
    .slice(0, RECENT);
  if (recent.length === 0) return null;

  const [last, before] = recent;
  const twins = recent.filter(
    other =>
      Math.abs(other.amount - entry.amount) <= Math.abs(entry.amount) * 0.02,
  );
  if (
    twins.length >= 2 &&
    twins.every(twin => twin.category === twins[0].category)
  ) {
    return twins[0].category;
  }
  if (!before || last.category === before.category) return last.category;

  const counts = new Map<string, number>();
  for (const { category } of recent) {
    if (category) counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  const [category, count] = [...counts].sort((a, b) => b[1] - a[1])[0];
  return count >= 3 && count / recent.length >= 0.6 ? category : null;
}

function daysBetween(a: string, b: string) {
  return Math.round(
    (Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) /
      (24 * 60 * 60 * 1000),
  );
}

/** Money between two banks can take a weekend plus a holiday. */
export const TRANSFER_DAYS = 5;

const TRANSFER_WORDS =
  /\b(vir|virt|virement|transfer|transfert|top ?up|payment from|sent from|to|from|versement|depot|deposit)\b/;
const CARD_WORDS = /\b(carte|cb|card|refund|remboursement)\b/;

type TransferHalf = Pick<
  PastEntry,
  'id' | 'date' | 'account' | 'amount' | 'payeeName' | 'bankName' | 'category'
> & { notes: string | null };

export type TransferContext = {
  accountNames: Map<string, string>;
  /** Accounts in another currency: 100 there is not 100 here. */
  currencies?: Map<string, string>;
  /** Newest first. */
  past: PastEntry[];
};

function textOf(half: TransferHalf) {
  return plain(
    [half.bankName, half.payeeName, half.notes].filter(Boolean).join(' '),
  );
}

function mentions(text: string, accountName: string | undefined) {
  // "LCL Current" is recognised by "lcl", never by "current"
  const words = plain(accountName ?? '')
    .split(/[^a-z0-9]+/)
    .filter(
      word =>
        word.length >= 3 &&
        !/^(account|compte|current|courant|checking|savings?|epargne|livret|bank|banque|card|carte|cash|main|joint|my|mon|the)$/.test(
          word,
        ),
    );
  return words.some(word => new RegExp(`\\b${word}\\b`).test(text));
}

/**
 * How sure we are that two entries with opposite amounts are one transfer.
 * From strong to weak: both texts were a transfer there before, a text names
 * the other account, one text was a transfer there or the same person is on
 * both sides, and at last nothing that says otherwise.
 */
const WAS_TRANSFER = 4;
const NAMES_ACCOUNT = 3;
const SAME_PERSON = 2;
const LIKELY = 1;

function transferEvidence(
  a: TransferHalf,
  b: TransferHalf,
  { accountNames, past }: TransferContext,
): number {
  const [textA, textB] = [textOf(a), textOf(b)];

  // What the same text was the last time it was sorted in that account
  const lastTime = (half: TransferHalf) => {
    const key = bankNameKey(half.bankName);
    return key === ''
      ? undefined
      : past.find(
          entry =>
            entry.id !== half.id &&
            entry.account === half.account &&
            (entry.transferAccount != null || entry.category != null) &&
            isSameDirection(entry.amount, half.amount) &&
            bankNameKey(entry.bankName) === key,
        );
  };
  const [lastA, lastB] = [lastTime(a), lastTime(b)];
  const [wasA, wasB] = [
    lastA?.transferAccount === b.account,
    lastB?.transferAccount === a.account,
  ];
  if (wasA && wasB) return WAS_TRANSFER;
  if (
    mentions(textA, accountNames.get(b.account)) ||
    mentions(textB, accountNames.get(a.account))
  ) {
    return NAMES_ACCOUNT;
  }
  // This text is always a purchase, or money from someone else
  if (
    (lastA && lastA.transferAccount == null) ||
    (lastB && lastB.transferAccount == null)
  ) {
    return 0;
  }
  if (wasA || wasB) return SAME_PERSON;
  const isTransferA = TRANSFER_WORDS.test(textA);
  const isTransferB = TRANSFER_WORDS.test(textB);
  const wordsA = readBankName(a.bankName ?? a.payeeName).telling;
  const wordsB = readBankName(b.bankName ?? b.payeeName).telling;
  const shared = wordsA.filter(word => wordsB.includes(word));
  if ((isTransferA || isTransferB) && shared.length >= 2) return SAME_PERSON;

  // A shop you buy from, or a refund, is not a transfer
  if (CARD_WORDS.test(textA) || CARD_WORDS.test(textB)) return 0;
  const isKnownShop = (half: TransferHalf) =>
    past.some(
      entry =>
        entry.id !== half.id &&
        entry.transferAccount == null &&
        entry.category != null &&
        bankNameKey(entry.bankName ?? entry.payeeName) ===
          bankNameKey(half.bankName ?? half.payeeName),
    );
  if (isKnownShop(a) || isKnownShop(b)) return 0;
  // Money sent to one person and money from another are not one transfer
  if (wordsA.length > 0 && wordsB.length > 0) return 0;
  return isTransferA && isTransferB ? LIKELY : 0;
}

/**
 * Pairs new entries with their other half among the entries of the user's
 * other accounts. The surest pairs go first, so two equal amounts on one day
 * do not take each other's half. An entry that already has a category is only
 * taken when the match is sure, so nobody's own choice is overwritten on a
 * hunch.
 */
export function matchTransfers(
  added: TransferHalf[],
  halves: TransferHalf[],
  context: TransferContext,
): Array<[entry: string, other: string]> {
  // Three accounts can move the same sum on one day; the pair that usually
  // does so goes first
  const habits = new Map<string, number>();
  for (const { account, transferAccount } of context.past) {
    if (transferAccount == null) continue;
    const key = `${account} ${transferAccount}`;
    habits.set(key, (habits.get(key) ?? 0) + 1);
  }

  const pairs = added.flatMap(entry =>
    halves
      .filter(
        other =>
          other.account !== entry.account &&
          entry.amount !== 0 &&
          other.amount === -entry.amount &&
          context.currencies?.get(other.account) ===
            context.currencies?.get(entry.account) &&
          Math.abs(daysBetween(other.date, entry.date)) <= TRANSFER_DAYS,
      )
      .map(other => ({
        entry,
        other,
        days: Math.abs(daysBetween(other.date, entry.date)),
        evidence: transferEvidence(entry, other, context),
        habit: habits.get(`${entry.account} ${other.account}`) ?? 0,
      }))
      .filter(({ evidence }) => evidence > 0),
  );
  pairs.sort(
    (a, b) => b.evidence - a.evidence || a.days - b.days || b.habit - a.habit,
  );

  const used = new Set<string>();
  const isFree = (pair: (typeof pairs)[number]) =>
    !used.has(pair.entry.id) && !used.has(pair.other.id);
  const result: Array<[string, string]> = [];
  for (const pair of pairs) {
    if (!isFree(pair)) continue;
    if (pair.evidence === LIKELY) {
      const isAlone = !pairs.some(
        rival =>
          rival !== pair &&
          isFree(rival) &&
          rival.entry.id !== pair.other.id &&
          (rival.entry === pair.entry || rival.other === pair.other),
      );
      if (
        !isAlone ||
        pair.days > 2 ||
        pair.entry.category != null ||
        pair.other.category != null
      ) {
        continue;
      }
    }
    used.add(pair.entry.id);
    used.add(pair.other.id);
    result.push([pair.entry.id, pair.other.id]);
  }
  return result;
}

/** A bill that waits for its payment. */
export type OpenBill = {
  id: string;
  account: string | null;
  payee: string | null;
  /** Names it may go by: its payee, its own name, its category. */
  names: string[];
  /** The least and most it is expected to be, as signed amounts. */
  amountFrom: number;
  amountTo: number;
  dueDate: string;
  /** The occurrence after this one, so weekly bills do not mix up. */
  nextDate: string | null;
  category?: string | null;
};

const BILL_EARLY_DAYS = 3;
const BILL_LATE_DAYS = 8;

type BillPayment = Pick<
  PastEntry,
  | 'id'
  | 'date'
  | 'account'
  | 'amount'
  | 'payee'
  | 'payeeName'
  | 'bankName'
  | 'category'
>;

/** Until how many days after its date a payment can be for a bill. */
function lateDaysFor(bill: Pick<OpenBill, 'dueDate' | 'nextDate'>) {
  return bill.nextDate
    ? Math.min(
        BILL_LATE_DAYS,
        Math.floor(daysBetween(bill.nextDate, bill.dueDate) / 2),
      )
    : BILL_LATE_DAYS;
}

/** Whether a payment of this day is for the date a bill is waiting for. */
export function isForDate(
  bill: Pick<OpenBill, 'dueDate' | 'nextDate'>,
  date: string,
) {
  const room = lateDaysFor(bill);
  const days = daysBetween(date, bill.dueDate);
  return (
    days >= -room &&
    (bill.nextDate == null ||
      days < daysBetween(bill.nextDate, bill.dueDate) - room)
  );
}

/** The closest payment first: by price, then by day. */
export function byFitToBill(
  bill: Pick<OpenBill, 'amountFrom' | 'amountTo' | 'dueDate'>,
) {
  const middle = (bill.amountFrom + bill.amountTo) / 2;
  // A tenth of the price off counts like being two days off
  const distance = (payment: Pick<PastEntry, 'amount' | 'date'>) =>
    Math.min(5, Math.abs(payment.amount - middle) / Math.abs(middle || 1)) *
      20 +
    Math.abs(daysBetween(payment.date, bill.dueDate));
  return (
    a: Pick<PastEntry, 'amount' | 'date'>,
    b: Pick<PastEntry, 'amount' | 'date'>,
  ) => distance(a) - distance(b);
}

/**
 * Pairs open bills with bank entries that paid them. The bank's name for a
 * company, the day and the price rarely match the bill to the letter, so a
 * matching name allows another price, and a matching price allows another
 * name when only one bill and one entry fit each other.
 */
export function matchBills(
  bills: OpenBill[],
  payments: BillPayment[],
  past: PastEntry[],
): Array<{ bill: string; payment: string }> {
  type Pair = {
    bill: OpenBill;
    payment: BillPayment;
    isNamed: boolean;
    days: number;
  };
  const pairs: Pair[] = [];

  for (const bill of bills) {
    const middle = (bill.amountFrom + bill.amountTo) / 2;
    const lateDays = lateDaysFor(bill);
    // The bank's names for it on the payments it had before
    const knownNames = new Set(
      past
        .filter(entry => entry.schedule === bill.id)
        .map(entry => bankNameKey(entry.bankName))
        .filter(Boolean),
    );

    for (const payment of payments) {
      if (bill.account != null && payment.account !== bill.account) continue;
      if (!isSameDirection(payment.amount, middle)) continue;
      const days = daysBetween(payment.date, bill.dueDate);
      if (days < -BILL_EARLY_DAYS || days > lateDays) continue;

      const isNamed =
        (bill.payee != null && payment.payee === bill.payee) ||
        knownNames.has(bankNameKey(payment.bankName)) ||
        bill.names.some(
          name =>
            isSameName(payment.bankName, name) ||
            isSameName(payment.payeeName, name),
        );
      const gap = Math.abs(payment.amount - middle);
      const isNearPrice = gap <= Math.abs(middle) * 0.25;
      // "Claude Sub" for "Anthropic Claude": one long word in common will do
      // when the price is close as well
      const isAlike =
        gap <= Math.abs(middle) * 0.1 &&
        bill.names.some(name => {
          const words = bankNameWords(name);
          return bankNameWords(payment.bankName ?? payment.payeeName).some(
            word => word.length >= 5 && words.includes(word),
          );
        });
      const isSamePrice =
        payment.amount >= Math.min(bill.amountFrom, bill.amountTo) - 1 &&
        payment.amount <= Math.max(bill.amountFrom, bill.amountTo) + 1 &&
        gap <= Math.abs(middle) * 0.02 + 1;
      // A shop you also pay other sums to is not this bill in disguise
      const isShop = past.some(
        entry =>
          entry.id !== payment.id &&
          entry.schedule !== bill.id &&
          ((entry.payee != null && entry.payee === payment.payee) ||
            bankNameKey(entry.bankName) === bankNameKey(payment.bankName)) &&
          Math.abs(entry.amount - payment.amount) >
            Math.abs(payment.amount) * 0.02,
      );
      // Unless it is this very price to the cent, an uneven one, in the
      // bill's own category: the bike rides and the bus pass of one company
      const isTellingPrice =
        bill.category != null &&
        payment.category === bill.category &&
        bill.amountFrom === bill.amountTo &&
        payment.amount === bill.amountFrom &&
        payment.amount % 100 !== 0;
      if (
        (isNamed && isNearPrice) ||
        isAlike ||
        (isSamePrice && (!isShop || isTellingPrice) && days <= 4)
      ) {
        pairs.push({
          bill,
          payment,
          isNamed: isNamed || isAlike,
          days: Math.abs(days),
        });
      }
    }
  }

  // Names first, then the nearest day; each bill and entry is used once
  pairs.sort(
    (a, b) => Number(b.isNamed) - Number(a.isNamed) || a.days - b.days,
  );
  const usedBills = new Set<string>();
  const usedPayments = new Set<string>();
  const result: Array<{ bill: string; payment: string }> = [];
  for (const pair of pairs) {
    if (usedBills.has(pair.bill.id) || usedPayments.has(pair.payment.id)) {
      continue;
    }
    if (!pair.isNamed) {
      const rivals = pairs.filter(
        other =>
          other !== pair &&
          !usedBills.has(other.bill.id) &&
          !usedPayments.has(other.payment.id) &&
          (other.bill === pair.bill || other.payment === pair.payment),
      );
      if (rivals.length > 0) continue;
    }
    usedBills.add(pair.bill.id);
    usedPayments.add(pair.payment.id);
    result.push({ bill: pair.bill.id, payment: pair.payment.id });
  }
  return result;
}
