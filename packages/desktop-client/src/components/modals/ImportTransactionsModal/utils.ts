import { format as formatDate_ } from '@actual-app/core/shared/months';
import { looselyParseAmount } from '@actual-app/core/shared/util';
import * as d from 'date-fns';

/** The files a bank may give that GuapWise can read. */
export const BANK_FILES = [
  'qif',
  'ofx',
  'qfx',
  'csv',
  'tsv',
  'xlsx',
  'xls',
  'xml',
];

export type DateFormat =
  | 'yyyy mm dd'
  | 'yy mm dd'
  | 'mm dd yyyy'
  | 'mm dd yy'
  | 'dd mm yyyy'
  | 'dd mm yy';

export const dateFormats = [
  { format: 'yyyy mm dd', label: 'YYYY MM DD' },
  { format: 'yy mm dd', label: 'YY MM DD' },
  { format: 'mm dd yyyy', label: 'MM DD YYYY' },
  { format: 'mm dd yy', label: 'MM DD YY' },
  { format: 'dd mm yyyy', label: 'DD MM YYYY' },
  { format: 'dd mm yy', label: 'DD MM YY' },
] as const satisfies Array<{ format: DateFormat; label: string }>;

export function isDateFormat(format: string): format is DateFormat {
  return dateFormats.some(f => f.format === format);
}

export function parseDate(
  str: string | number | null | Array<unknown> | object,
  order: DateFormat,
): string | null {
  if (typeof str !== 'string') {
    return null;
  }

  function pad(v: string) {
    return v && v.length === 1 ? '0' + v : v;
  }

  const dateGroups = (a: number, b: number) => (str: string) => {
    const parts = str
      .replace(/\bjan(\.|uary)?\b/i, '01')
      .replace(/\bfeb(\.|ruary)?\b/i, '02')
      .replace(/\bmar(\.|ch)?\b/i, '03')
      .replace(/\bapr(\.|il)?\b/i, '04')
      .replace(/\bmay\.?\b/i, '05')
      .replace(/\bjun(\.|e)?\b/i, '06')
      .replace(/\bjul(\.|y)?\b/i, '07')
      .replace(/\baug(\.|ust)?\b/i, '08')
      .replace(/\bsep(\.|t\.?|tember)?\b/i, '09')
      .replace(/\boct(\.|ober)?\b/i, '10')
      .replace(/\bnov(\.|ember)?\b/i, '11')
      .replace(/\bdec(\.|ember)?\b/i, '12')
      .replace(/^[^\d]+/, '')
      .replace(/[^\d]+$/, '')
      .split(/[^\d]+/);
    if (parts.length >= 3) {
      return parts.slice(0, 3);
    }

    const digits = str.replace(/[^\d]/g, '');
    return [digits.slice(0, a), digits.slice(a, a + b), digits.slice(a + b)];
  };
  const yearFirst = dateGroups(4, 2);
  const twoDig = dateGroups(2, 2);

  let parts: string[], year: string, month: string, day: string;
  switch (order) {
    case 'dd mm yyyy':
      parts = twoDig(str);
      year = parts[2];
      month = parts[1];
      day = parts[0];
      break;
    case 'dd mm yy':
      parts = twoDig(str);
      year = `20${parts[2]}`;
      month = parts[1];
      day = parts[0];
      break;
    case 'yyyy mm dd':
      parts = yearFirst(str);
      year = parts[0];
      month = parts[1];
      day = parts[2];
      break;
    case 'yy mm dd':
      parts = twoDig(str);
      year = `20${parts[0]}`;
      month = parts[1];
      day = parts[2];
      break;
    case 'mm dd yy':
      parts = twoDig(str);
      year = `20${parts[2]}`;
      month = parts[0];
      day = parts[1];
      break;
    default:
    case 'mm dd yyyy':
      parts = twoDig(str);
      year = parts[2];
      month = parts[0];
      day = parts[1];
  }

  const parsed = `${year}-${pad(month)}-${pad(day)}`;
  if (!d.isValid(d.parseISO(parsed))) {
    return null;
  }
  return parsed;
}

/**
 * The order of day, month and year in a bank file. One date such as
 * 03/12/2026 can be read two ways, so every date in the file counts, and the
 * user's own date format settles a draw.
 */
export function guessDateFormat(
  dates: Array<Parameters<typeof parseDate>[0]>,
  userFormat: string,
): DateFormat | null {
  const filled = dates.filter(date => typeof date === 'string' && date !== '');
  const firstPart = userFormat.slice(0, 1).toLowerCase();
  // Hardly any bank writes the year first in two digits, so that comes last
  const rank = (format: DateFormat) =>
    format === 'yy mm dd' ? 2 : format.startsWith(firstPart) ? 0 : 1;
  const inOrder = dateFormats
    .map(({ format }) => format)
    .sort((a, b) => rank(a) - rank(b));

  let best: DateFormat | null = null;
  let bestCount = 0;
  for (const format of inOrder) {
    const count = filled.filter(date => parseDate(date, format) != null).length;
    if (count > bestCount) {
      best = format;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Many European banks put semicolons (or tabs) between the columns. Read with
 * the wrong separator, such a file arrives as one wide column.
 */
export function guessDelimiter(
  transaction: Record<string, unknown>,
  current = ',',
) {
  const columns = Object.entries(transaction);
  for (const delimiter of [';', '\t', '|', ',']) {
    if (delimiter === current) continue;
    const isPacked = columns.some(
      ([name, value]) =>
        name.split(delimiter).length > columns.length ||
        String(value ?? '').split(delimiter).length > columns.length,
    );
    if (isPacked) {
      return delimiter;
    }
  }
  return null;
}

export function formatDate(
  date: Parameters<typeof formatDate_>[0] | null,
  format: Parameters<typeof formatDate_>[1],
) {
  if (!date) {
    return null;
  }
  try {
    return formatDate_(date, format);
  } catch {}
  return null;
}

export type ImportTransaction = {
  trx_id: string;
  existing: boolean;
  ignored: boolean;
  selected: boolean;
  selected_merge: boolean;
  amount: number;
  inflow: number;
  outflow: number;
  inOut: string;
  imported_payee?: string;
  payee_name?: string;
  notes?: string;
  category?: string;
  date?: string;
} & Record<string, string | number | boolean>;

type ImportCategory = {
  id: string;
  name: string;
};

export function parseCategoryFields(
  trans: Pick<ImportTransaction, 'category'>,
  categories: ImportCategory[],
) {
  const match = categories.find(
    category =>
      category.id !== trans.category && category.name === trans.category,
  );
  return match?.id ?? null;
}

export type FieldMapping = {
  date: string | null;
  amount: string | null;
  payee: string | null;
  notes: string | null;
  inOut: string | null;
  category: string | null;
  outflow: string | null;
  inflow: string | null;
};

// How banks name their columns, in the languages GuapWise users meet most
const COLUMN_NAMES = {
  date: /date|datum|fecha/i,
  amount: /amount|montant|betrag|bedrag|importe/i,
  category: /category/i,
  payee: /payee|merchant|counterparty|beneficiary|libell|description/i,
  notes: /notes|memo|reference/i,
  outflow: /debit|débit|paid out|money out|withdrawal|outflow/i,
  inflow: /credit|crédit|paid in|money in|deposit|lodg|inflow/i,
};
// Second choice, when no column has one of the names above
const DETAILS = /narration|remark|details|particulars/i;
const NOT_WORDS = /date|balance|solde|saldo/i;

/** Which column of a bank file holds what: by its name first, then its value */
export function guessFieldMappings(
  transaction: Record<string, unknown>,
): Partial<FieldMapping> {
  const fields = Object.entries(transaction);
  const taken = new Set<string>();

  function find(test: (name: string, value: string) => boolean) {
    const found = fields.find(
      ([name, value]) => !taken.has(name) && test(name, String(value ?? '')),
    );
    return found ? found[0] : null;
  }
  function take(name: string | null) {
    if (name != null) {
      taken.add(name);
    }
    return name;
  }
  const named = (key: keyof typeof COLUMN_NAMES) =>
    find(name => COLUMN_NAMES[key].test(name));
  // "₦5,000.00", "NGN 5,000.00" and "--" are amounts too
  const isAmountOrEmpty = (value: string) =>
    /^[-+]*[.,\d\s]*$/.test(value.replace(/\p{Sc}|[A-Z]{3}/gu, ''));

  const date = take(
    named('date') ??
      find((_name, value) => /^\d+[-/.]\d+[-/.]\d+$/.test(value)),
  );
  const paidOut = find(
    (name, value) => COLUMN_NAMES.outflow.test(name) && isAmountOrEmpty(value),
  );
  const paidIn = find(
    (name, value) =>
      name !== paidOut &&
      COLUMN_NAMES.inflow.test(name) &&
      isAmountOrEmpty(value),
  );
  let amount = named('amount');
  let outflow: string | null = null;
  let inflow: string | null = null;
  // "Debit amount" beside "Credit amount" is only half of the payments
  const isHalf = amount === paidOut || amount === paidIn;
  if (paidOut != null && paidIn != null && (amount == null || isHalf)) {
    amount = null;
    outflow = take(paidOut);
    inflow = take(paidIn);
  } else {
    amount = take(amount ?? find((_name, value) => /^-?[.,\d]+$/.test(value)));
  }
  const category = take(named('category'));
  const notesByName = named('notes');
  const payee = take(
    named('payee') ??
      find(name => DETAILS.test(name)) ??
      find(name => name !== notesByName && !NOT_WORDS.test(name)) ??
      find(() => true),
  );
  const notes =
    take(notesByName !== payee ? notesByName : null) ??
    take(find(name => !NOT_WORDS.test(name)) ?? find(() => true));
  const inOut = find(() => true);

  return {
    date,
    amount,
    payee,
    notes,
    inOut,
    category,
    ...(outflow && inflow ? { outflow, inflow } : {}),
  };
}

/**
 * Whether the columns someone chose for an earlier file are in this one too.
 * Banks change their files, and people have more than one.
 */
export function doMappingsFit(
  mappings: Partial<FieldMapping>,
  transaction: Record<string, unknown>,
) {
  const { date, payee, amount, outflow, inflow } = mappings;
  return [date, payee, amount, outflow, inflow].every(
    column =>
      column == null || column === 'choose-field' || column in transaction,
  );
}

export function applyFieldMappings(
  transaction: ImportTransaction,
  mappings: FieldMapping,
) {
  const result: Partial<ImportTransaction> = {};
  for (const [originalField, target] of Object.entries(mappings)) {
    const field = originalField === 'payee' ? 'payee_name' : originalField;
    result[field] = transaction[target || field];
  }
  // Keep preview fields on the mapped transactions
  result.trx_id = transaction.trx_id;
  result.existing = transaction.existing;
  result.ignored = transaction.ignored;
  result.selected = transaction.selected;
  result.selected_merge = transaction.selected_merge;
  result.tombstone = transaction.tombstone;
  return result as ImportTransaction;
}

function parseAmount(
  amount: number | string | undefined | null,
  mapper: (parsed: number) => number,
) {
  if (amount == null) {
    return null;
  }

  const parsed =
    typeof amount === 'string' ? looselyParseAmount(amount) : amount;

  if (parsed === null) {
    return null;
  }

  return mapper(parsed);
}

export function parseAmountFields(
  trans: Partial<ImportTransaction>,
  splitMode: boolean,
  inOutMode: boolean,
  outValue: string,
  flipAmount: boolean,
  multiplierAmount: string,
) {
  const multiplier = parseFloat(multiplierAmount) || 1.0;

  /** Keep track of the transaction amount as inflow and outflow.
   *
   * Inflow/outflow is taken from a positive/negative transaction amount
   * respectively, or the inflow/outflow fields if split mode is enabled.
   */
  const value = {
    outflow: 0,
    inflow: 0,
  };

  // Determine the base value of the transaction from the amount or inflow/outflow fields
  if (splitMode && !inOutMode) {
    // Split mode is a little weird; first we look for an outflow and
    // if that has a value, we never want to show a number in the
    // inflow. Same for `amount`; we choose outflow first and then inflow
    value.outflow = parseAmount(trans.outflow, n => -Math.abs(n)) || 0;
    value.inflow = value.outflow
      ? 0
      : parseAmount(trans.inflow, n => Math.abs(n)) || 0;
  } else {
    const amount = parseAmount(trans.amount, n => n) || 0;
    if (amount >= 0) value.inflow = amount;
    else value.outflow = amount;
  }

  // Apply in/out
  if (inOutMode) {
    // The 'In/Out' field of a transaction will tell us
    // whether the transaction value is inflow or outflow.
    const transactionValue = value.outflow || value.inflow;
    if (trans.inOut === outValue) {
      value.outflow = -Math.abs(transactionValue);
      value.inflow = 0;
    } else {
      value.inflow = Math.abs(transactionValue);
      value.outflow = 0;
    }
  }

  // Apply flip
  if (flipAmount) {
    const oldInflow = value.inflow;
    value.inflow = Math.abs(value.outflow);
    value.outflow = -Math.abs(oldInflow);
  }

  // Apply multiplier
  value.inflow *= multiplier;
  value.outflow *= multiplier;

  if (splitMode) {
    return {
      amount: value.outflow || value.inflow,
      outflow: value.outflow,
      inflow: value.inflow,
    };
  } else {
    return {
      amount: value.outflow || value.inflow,
      outflow: null,
      inflow: null,
    };
  }
}

export function filterByStartDate(
  transactions: ImportTransaction[],
  startDate: string,
  isPreParsedDate: boolean,
  fieldMappings: FieldMapping | null,
  parseDateFormat: DateFormat | null,
): ImportTransaction[] {
  if (!startDate) return transactions;
  return transactions.filter(trans => {
    const mapped = fieldMappings
      ? applyFieldMappings(trans, fieldMappings)
      : trans;
    const date = isPreParsedDate
      ? (mapped.date ?? null)
      : parseDateFormat
        ? parseDate(mapped.date ?? null, parseDateFormat)
        : null;
    // Keep transactions with unparseable dates (they'll error later in the normal flow)
    return date == null || date >= startDate;
  });
}

export function stripCsvImportTransaction(transaction: ImportTransaction) {
  const {
    existing: _existing,
    ignored: _ignored,
    selected: _selected,
    selected_merge: _selected_merge,
    trx_id: _trx_id,
    tombstone: _tombstone,
    ...trans
  } = transaction;

  return trans;
}
