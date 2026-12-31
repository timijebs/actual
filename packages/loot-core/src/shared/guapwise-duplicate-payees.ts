/**
 * GuapWise: which payees look like one shop under several names, such as
 * "Monoprix" and "CARTE 12/11 MONOPRIX 1503". These are only suggestions: the
 * user looks at them and decides, so a doubtful pair is better left out than
 * put in.
 */
import {
  bankNameWords,
  containsName,
  TELLING_WORDS,
} from './guapwise-smart-sync';
import { getNormalisedString } from './normalisation';

export type NamedPayee = { id: string; name: string };

/** Every remembered "these are different" has this in front of its own id. */
export const DIFFERENT_PAYEES_PREFIX = 'guapwise-different-payees-';

/** A bank that writes the date in the name makes a new one every time. */
const MOST_NAMES = 40;

/** A name of only such words says what a shop is, not which one. */
const KINDS_OF_SHOP = new Set(
  (
    'boulangerie patisserie boucherie pharmacie restaurant resto cafe bar ' +
    'brasserie hotel tabac presse epicerie supermarche marche coiffeur ' +
    'garage parking essence station medecin docteur dentiste ecole mairie ' +
    'banque assurance assurances loyer salaire impots taxi pizzeria pizza ' +
    'kebab librairie fleuriste cinema theatre musee opticien laverie peage ' +
    'bakery butcher pharmacy chemist coffee pub grocery groceries ' +
    'supermarket market shop store hairdresser barber gas petrol fuel ' +
    'doctor dentist school bank insurance rent salary tax taxes cinema ' +
    'theater museum laundry toll gym club association ' +
    'refund remboursement cash atm retrait withdrawal interest interets ' +
    'fees frais'
  ).split(' '),
);

/** "Free" and "Free Mobile" are two companies, each with its own bill. */
const OTHER_BRANCH = new Set(
  'mobile bank banque insurance assurance assurances travel voyages'.split(' '),
);

const DATE = /\b\d{2}\/\d{2}(?:\/\d{2,4})?\b/g;
const BANK_CODE =
  /\b(?:carte|cb|card|vir|virement|prlv|prelevement|sepa|payment)\b/;

type ReadName = {
  payee: NamedPayee;
  /** The whole name, without capitals, accents and double spaces. */
  plain: string;
  words: string[];
  joined: string;
  /** Written by a bank, so its numbers say nothing about who it is. */
  isCoded: boolean;
  /** "Loan 1" and "Loan 2" differ only here. */
  numbers: string;
  /** What follows the first comma: "Smith, Ann" and "Smith, Bob". */
  tail: string;
};

function readName(payee: NamedPayee): ReadName {
  const plain = getNormalisedString(payee.name).replace(/\s+/g, ' ').trim();
  // "SHOP\TOWN\ FR": a town alone would match every shop there
  const words = bankNameWords(payee.name.split('\\')[0]);
  const withoutDates = plain.replace(DATE, ' ');
  const comma = plain.indexOf(',');
  return {
    payee,
    plain,
    words,
    joined: words.join(''),
    isCoded:
      withoutDates.length !== plain.length ||
      BANK_CODE.test(plain) ||
      /\d{3}/.test(plain),
    numbers: (withoutDates.match(/\b\d+\b/g) ?? []).join(' '),
    tail: comma < 0 ? '' : bankNameWords(plain.slice(comma + 1)).join(' '),
  };
}

/** One letter more, less or different, or two swapped. */
function isOneTypoApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) {
    return false;
  }
  let start = 0;
  while (start < a.length && a[start] === b[start]) {
    start++;
  }
  let end = 0;
  while (
    end < Math.min(a.length, b.length) - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  ) {
    end++;
  }
  const restA = a.slice(start, a.length - end);
  const restB = b.slice(start, b.length - end);
  return (
    (restA.length <= 1 && restB.length <= 1) ||
    (restA.length === 2 &&
      restB.length === 2 &&
      restA[0] === restB[1] &&
      restA[1] === restB[0])
  );
}

function canHaveTypo({ joined }: ReadName) {
  // In a short name one letter is often the whole difference
  return joined.length >= 7 && !/\d/.test(joined);
}

/** Whether the longer name is the shorter one with a town or code added. */
function isLongerForm(short: ReadName, long: ReadName) {
  const { words } = short;
  if (
    words.length >= long.words.length ||
    words.every(word => KINDS_OF_SHOP.has(word)) ||
    !containsName(long.words, words)
  ) {
    return false;
  }
  // Bank texts put a word in front, such as who runs the till. In a name
  // someone chose, it matters: "Boulangerie Paul" is not "Paul".
  if (long.words.indexOf(words[0]) > (long.isCoded ? 1 : 0)) {
    return false;
  }
  return !long.words.some(
    word =>
      !words.includes(word) &&
      (OTHER_BRANCH.has(word) || TELLING_WORDS.has(word)),
  );
}

function looksTheSame(a: ReadName, b: ReadName): boolean {
  if (a.plain === b.plain) {
    return true;
  }
  if (a.words.length === 0 || b.words.length === 0) {
    return false;
  }
  if (!a.isCoded && !b.isCoded && a.numbers !== b.numbers) {
    return false;
  }
  if (a.tail && b.tail && a.tail !== b.tail) {
    return false;
  }
  if (a.joined === b.joined) {
    // "C&A" and "CA" are too short to say
    return a.joined.length >= 3 || a.words.length === b.words.length;
  }
  return (
    isLongerForm(a, b) ||
    isLongerForm(b, a) ||
    (canHaveTypo(a) && canHaveTypo(b) && isOneTypoApart(a.joined, b.joined))
  );
}

/** What two names must share to be compared at all, for long lists. */
function sharedKeys(name: ReadName): Set<string> {
  const keys = new Set([`=${name.plain}`]);
  if (name.joined) {
    keys.add(`#${name.joined}`);
  }
  for (const word of name.words) {
    // A bank may cut the last word off after four letters
    keys.add(word.slice(0, 4));
  }
  if (canHaveTypo(name)) {
    for (let i = 0; i < name.joined.length; i++) {
      keys.add(`~${name.joined.slice(0, i)}${name.joined.slice(i + 1)}`);
    }
    keys.add(`~${name.joined}`);
  }
  return keys;
}

function pairKey(a: string, b: string) {
  return a < b ? `${a} ${b}` : `${b} ${a}`;
}

/**
 * Groups of payees that look like one and the same. Each payee is in one
 * group at most, and `different` holds the groups the user turned down: no
 * two of those names are suggested together again.
 */
export function findDuplicatePayees<T extends NamedPayee>(
  payees: readonly T[],
  different: ReadonlyArray<readonly string[]> = [],
): T[][] {
  const turnedDown = new Set<string>();
  for (const ids of different) {
    ids.forEach((a, index) =>
      ids.slice(index + 1).forEach(b => turnedDown.add(pairKey(a, b))),
    );
  }

  const byId = new Map(payees.map(payee => [payee.id, payee]));
  // The shortest name is the plainest one, and gathers the others around it.
  // So "Marie" may bring two people together, but never one through another.
  const names = payees
    .map(readName)
    .filter(({ plain }) => plain !== '')
    .sort(
      (a, b) =>
        a.words.length - b.words.length ||
        a.plain.length - b.plain.length ||
        (a.plain < b.plain ? -1 : a.plain > b.plain ? 1 : 0),
    );
  const keysOf = names.map(sharedKeys);
  const byKey = new Map<string, number[]>();
  keysOf.forEach((keys, index) => {
    for (const key of keys) {
      const list = byKey.get(key);
      if (list) {
        list.push(index);
      } else {
        byKey.set(key, [index]);
      }
    }
  });

  const isTaken = new Set<number>();
  const groups: T[][] = [];
  names.forEach((name, index) => {
    if (isTaken.has(index)) {
      return;
    }
    const nearby = new Set<number>();
    for (const key of keysOf[index]) {
      for (const other of byKey.get(key) ?? []) {
        if (other > index && !isTaken.has(other)) {
          nearby.add(other);
        }
      }
    }
    const members = [index];
    for (const other of [...nearby].sort((a, b) => a - b)) {
      if (members.length === MOST_NAMES) {
        break;
      }
      const isNew = members.every(
        member =>
          !turnedDown.has(
            pairKey(names[member].payee.id, names[other].payee.id),
          ),
      );
      if (isNew && looksTheSame(name, names[other])) {
        members.push(other);
      }
    }
    if (members.length > 1) {
      members.forEach(member => isTaken.add(member));
      groups.push(
        members.flatMap(member => byId.get(names[member].payee.id) ?? []),
      );
    }
  });
  return groups.sort((a, b) => a[0].name.localeCompare(b[0].name));
}

/** The groups that were turned down, from the synced preferences. */
export function readDifferentPayees(
  prefs: Readonly<Record<string, string | undefined>>,
): string[][] {
  return Object.entries(prefs).flatMap(([key, value]) => {
    if (!key.startsWith(DIFFERENT_PAYEES_PREFIX) || !value) {
      return [];
    }
    try {
      const ids: unknown = JSON.parse(value);
      return Array.isArray(ids)
        ? [ids.filter((id): id is string => typeof id === 'string')]
        : [];
    } catch {
      return [];
    }
  });
}
