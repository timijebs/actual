// GuapWise targets: what each category's target asks for in a month.
//
// GuapWise works targets out itself, the way YNAB does, instead of running
// Actual's template engine: the engine only stores its answer for months it
// ran in, and its "refill" and "by a date" maths differ from YNAB's. The same
// rules feed the Budget rows, the category pane and Quick fill.
import * as monthUtils from './months';

/**
 * How the target treats money already in the category:
 * - set-aside: the whole amount is added again every time.
 * - refill: the category is topped back up to the amount.
 * - balance: a balance to build up and keep (long-term savings).
 */
export type TargetMode = 'set-aside' | 'refill' | 'balance';

export type GwTarget = {
  cadence: 'weekly' | 'monthly' | 'yearly' | 'custom';
  /** Integer cents. */
  amount: number;
  mode: TargetMode;
  /** Weekly: 0 = Sunday … 6 = Saturday. */
  weekday?: number;
  /** Weekly: every so many weeks; 1 (or none) is every week. */
  every?: number;
  /**
   * Weekly, every 2 weeks or more: one of the days it's due ("2026-12-11"),
   * which tells the weeks it falls in apart from the weeks it skips.
   */
  anchor?: string | null;
  /** Monthly: the day it's due; null means the end of the month. */
  day?: number | null;
  /** Yearly and custom: the date it's due ("2027-10-31"); null for none. */
  due?: string | null;
  /** Custom: start again after the due date, every so many months or years. */
  repeat?: { every: number; unit: 'month' | 'year' } | null;
  /**
   * Refill: the most it asks for in one month, integer cents, so a big
   * top-up is spread over several months. Null or none: no limit.
   */
  cap?: number | null;
  /**
   * The first month the target applies ("2027-01"). Earlier months have no
   * target at all, as if it did not exist yet. Null or none: every month.
   */
  from?: string | null;
};

export type TargetMonth = {
  /** The month to work out ("2026-12"). */
  month: string;
  /** This month, as the calendar says ("2026-12"). */
  currentMonth: string;
  /** Assigned in the month, integer cents. */
  budgeted: number;
  /** What rolled in from last month, integer cents. */
  carried: number;
  /** Available at the end of the month, integer cents. */
  balance: number;
  isSnoozed?: boolean;
  /**
   * Pay in N instalments of the category in the month, positive cents. They
   * were bought already, so they come on top of what the target asks for.
   */
  extra?: number;
};

export type TargetResult = {
  /** What the target asks for in this month, in total. */
  amount: number;
  /**
   * What the target costs in a month, for What my month costs. The same as
   * `amount`, except for a refill with a monthly limit: never more than it.
   */
  cost: number;
  /** How much of that is in. */
  funded: number;
  /** Still to assign this month (0 when snoozed). */
  need: number;
  /** Fill of the category's bar, 0 to 100. */
  progress: number;
  /** A balance to build up: the bar shows the whole way there. */
  isBalance: boolean;
  /** The day of this month it's due, for "by the 24th"; null otherwise. */
  dueDay: number | null;
  /** For a dated target: the month it's due ("2027-10"). */
  dueMonth: string | null;
  /**
   * A balance with no date: what's still missing, "needed eventually". It
   * asks for nothing in any month, so Quick fill leaves it alone.
   */
  eventually: number | null;
  /**
   * A one-off dated target whose date has passed ("2027-01-05"): it asks
   * for nothing any more, and is neither reached nor missed until edited.
   */
  overdue?: string | null;
  /** The part of `amount` that is Pay in N instalments. */
  extra?: number;
};

/** Whether the target already applies in `month` (it starts at `from`). */
export function isTargetActive(
  target: Pick<GwTarget, 'from'> | null | undefined,
  month: string,
): boolean {
  return target != null && (!target.from || month >= target.from);
}

function percent(part: number, whole: number) {
  if (whole <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round((part / whole) * 100)));
}

/** The next due date on or after `month`, for a target that repeats. */
export function nextDueDate(target: GwTarget, month: string): string | null {
  if (!target.due) return null;
  const first = target.due;
  let due = first;
  const step =
    target.cadence === 'yearly'
      ? { every: 1, unit: 'year' as const }
      : (target.repeat ?? null);
  if (!step) return due;
  const every = Math.max(1, step.every) * (step.unit === 'year' ? 12 : 1);
  for (let i = 1; i <= 1200 && monthUtils.monthFromDate(due) < month; i++) {
    // Always from the first date: the 31st is back after a short month
    due = addMonthsToDate(first, every * i);
  }
  return due;
}

/** "2026-06-15" plus some months, keeping the day where the month has it. */
function addMonthsToDate(date: string, months: number) {
  const nextMonth = monthUtils.addMonths(
    monthUtils.monthFromDate(date),
    months,
  );
  const lastDay = monthUtils.getDay(monthUtils.lastDayOfMonth(nextMonth));
  const day = Math.min(monthUtils.getDay(date), lastDay);
  return `${nextMonth}-${String(day).padStart(2, '0')}`;
}

/** How many weeks apart a weekly target's days are (1: every week). */
function weeksApart(target: GwTarget) {
  return Math.max(1, Math.round(target.every ?? 1));
}

/** The day of the week a weekly target falls on. */
function weekdayOf(target: GwTarget) {
  if (weeksApart(target) > 1 && target.anchor) {
    return monthUtils.parseDate(target.anchor).getDay();
  }
  return target.weekday ?? 0;
}

/** Whether `date` is one of the weeks an every-N-weeks target falls in. */
function isOnWeek(target: GwTarget, date: string) {
  const every = weeksApart(target);
  if (every === 1 || !target.anchor) return true;
  const weeks = Math.round(
    monthUtils.differenceInCalendarDays(date, target.anchor) / 7,
  );
  return ((weeks % every) + every) % every === 0;
}

/**
 * The days in `month` a weekly target is due: every chosen weekday, or for
 * "every 2 weeks" and up, only the weeks that line up with its anchor.
 */
export function weeklyDates(target: GwTarget, month: string): string[] {
  const first = monthUtils.firstDayOfMonth(month);
  const last = monthUtils.lastDayOfMonth(month);
  const offset =
    (weekdayOf(target) - monthUtils.parseDate(first).getDay() + 7) % 7;
  const dates: string[] = [];
  for (
    let date = monthUtils.addDays(first, offset);
    date <= last;
    date = monthUtils.addDays(date, 7)
  ) {
    if (isOnWeek(target, date)) dates.push(date);
  }
  return dates;
}

/** A weekly target's next day on or after `from` ("2026-12-06"). */
export function nextWeeklyDate(target: GwTarget, from: string): string {
  const offset =
    (weekdayOf(target) - monthUtils.parseDate(from).getDay() + 7) % 7;
  let date = monthUtils.addDays(from, offset);
  for (let i = 0; i < weeksApart(target) && !isOnWeek(target, date); i++) {
    date = monthUtils.addDays(date, 7);
  }
  return date;
}

/**
 * What a target asks for in one month, with YNAB's rules:
 * - Weekly: the amount once for every chosen weekday in the month, or every
 *   2nd, 3rd… one for a target that skips weeks.
 * - Monthly: the amount every month. "Refill" counts what's already there,
 *   but only up to the current month: a future month expects this month's
 *   money to be spent first, so it asks for the full amount again.
 * - Refill with a monthly limit: tops up by no more than the limit in one
 *   month, so a big gap is closed over several months.
 * - By a date: what's left to reach the amount, spread over the months
 *   until it's due. A balance target counts what's already saved.
 */
export function evaluateTarget(
  target: GwTarget,
  {
    month,
    currentMonth,
    budgeted,
    carried,
    balance,
    isSnoozed,
    extra: payInN = 0,
  }: TargetMonth,
): TargetResult {
  const instalments = Math.max(0, Math.round(payInN));
  const amount = Math.max(0, target.amount);
  const carriedIn = Math.max(0, carried);
  const isFuture = month > currentMonth;
  const finish = (
    asked: number,
    funded: number,
    extra: Partial<TargetResult> = {},
  ): TargetResult => {
    const total = Math.max(0, Math.round(asked)) + instalments;
    const need = isSnoozed ? 0 : Math.max(0, total - funded);
    return {
      amount: total,
      cost: total,
      extra: instalments,
      funded,
      need,
      progress: percent(funded, total),
      isBalance: false,
      dueDay: null,
      dueMonth: null,
      eventually: null,
      ...extra,
    };
  };

  const dated = target.cadence === 'yearly' || target.due != null;
  if (!dated) {
    if (target.mode === 'balance') {
      // A balance to reach, with no date: like YNAB, nothing is asked for
      // in any month; it's just "needed eventually".
      return {
        ...finish(0, Math.max(0, budgeted)),
        progress: percent(balance, amount),
        isBalance: true,
        eventually: Math.max(0, amount - Math.max(0, balance)),
      };
    }
    const perMonth =
      target.cadence === 'weekly'
        ? amount * weeklyDates(target, month).length
        : amount;
    const isRefill = target.mode === 'refill';
    const already = isRefill && !isFuture ? Math.min(carriedIn, perMonth) : 0;
    const cap =
      isRefill && target.cap != null && target.cap > 0 ? target.cap : null;
    // With a limit, the month only aims as high as the limit can take it.
    const level = cap == null ? perMonth : Math.min(perMonth, already + cap);
    const dueDay =
      target.cadence === 'monthly'
        ? Math.min(
            target.day ?? 31,
            monthUtils.getDay(monthUtils.lastDayOfMonth(month)),
          )
        : null;
    return finish(level, already + Math.max(0, budgeted), {
      dueDay,
      cost: (cap == null ? perMonth : Math.min(perMonth, cap)) + instalments,
    });
  }

  const due = nextDueDate(target, month);
  if (!due) return finish(0, 0);
  const dueMonth = monthUtils.monthFromDate(due);
  const isPast = dueMonth < month;
  if (isPast && target.mode === 'set-aside') {
    // A one-off date that has passed: like YNAB, the month asks for
    // nothing, but the target is not "reached" either.
    return {
      ...finish(0, Math.max(0, budgeted)),
      progress: 0,
      dueMonth,
      overdue: due,
    };
  }
  const counted = target.mode === 'set-aside' && isPast ? 0 : carriedIn;
  const left = Math.max(0, amount - counted);
  const monthsLeft = isPast
    ? 1
    : monthUtils.differenceInCalendarMonths(dueMonth, month) + 1;
  // Like YNAB, round each month's share up to the cent.
  const perMonth =
    isPast && target.mode === 'set-aside' ? 0 : left / monthsLeft;
  const result = finish(Math.ceil(perMonth), Math.max(0, budgeted), {
    dueMonth,
    dueDay: dueMonth === month ? monthUtils.getDay(due) : null,
  });
  if (target.mode === 'balance') {
    return {
      ...result,
      progress: percent(balance, amount),
      isBalance: true,
    };
  }
  return result;
}

/**
 * A category's targets over time: each applies from its `from` month until
 * the next one starts, so a target can change from a month on without
 * touching earlier months. Saved as one target, or a list of them.
 */
export function readTargets(value: string | null | undefined): GwTarget[] {
  if (!value) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return [];
  }
  const items = Array.isArray(parsed) ? parsed : [parsed];
  const targets = items
    .map(item => readTarget(JSON.stringify(item)))
    .filter((target): target is GwTarget => target != null);
  return sortTargets(targets);
}

function sortTargets(targets: GwTarget[]): GwTarget[] {
  return [...targets].sort((a, b) =>
    (a.from ?? '').localeCompare(b.from ?? ''),
  );
}

/** The target that applies in `month`, if any. */
export function targetForMonth(
  targets: readonly GwTarget[],
  month: string,
): GwTarget | null {
  let found: GwTarget | null = null;
  for (const target of sortTargets([...targets])) {
    if (isTargetActive(target, month)) found = target;
  }
  return found;
}

/** The target that comes after `target` in the list, if any. */
export function nextTargetAfter(
  targets: readonly GwTarget[],
  target: GwTarget,
): GwTarget | null {
  const sorted = sortTargets([...targets]);
  return (
    sorted.find(
      each => each !== target && (each.from ?? '') > (target.from ?? ''),
    ) ?? null
  );
}

/** Saves targets the way `readTargets` reads them; '' for none. */
export function serializeTargets(targets: readonly GwTarget[]): string {
  const sorted = sortTargets([...targets]);
  if (sorted.length === 0) return '';
  return JSON.stringify(sorted.length === 1 ? sorted[0] : sorted);
}

/**
 * The list after editing one target. `replacing` is the target that was
 * open in the editor (null for a new one); `next` is the edited target, or
 * null to delete. Any other target starting in the same month gives way.
 */
export function replaceTarget(
  targets: readonly GwTarget[],
  replacing: GwTarget | null,
  next: GwTarget | null,
): GwTarget[] {
  const others = targets.filter(target => target !== replacing);
  if (!next) return sortTargets(others);
  return sortTargets([
    ...others.filter(target => (target.from ?? '') !== (next.from ?? '')),
    next,
  ]);
}

const MONTH = /^\d{4}-\d{2}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Reads a target saved as JSON; null when there's none or it's broken. */
export function readTarget(value: string | null | undefined): GwTarget | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const field = (key: string): unknown => Reflect.get(parsed, key);
    const cadence = field('cadence');
    const mode = field('mode');
    const amount = field('amount');
    if (
      (cadence !== 'weekly' &&
        cadence !== 'monthly' &&
        cadence !== 'yearly' &&
        cadence !== 'custom') ||
      (mode !== 'set-aside' && mode !== 'refill' && mode !== 'balance') ||
      typeof amount !== 'number' ||
      !Number.isFinite(amount)
    ) {
      return null;
    }
    const weekday = field('weekday');
    const weeks = field('every');
    const anchor = field('anchor');
    const cap = field('cap');
    const from = field('from');
    const day = field('day');
    const due = field('due');
    const repeat = field('repeat');
    let every: unknown = null;
    let unit: unknown = null;
    if (typeof repeat === 'object' && repeat !== null) {
      every = Reflect.get(repeat, 'every');
      unit = Reflect.get(repeat, 'unit');
    }
    return {
      cadence,
      mode,
      amount: Math.round(amount),
      weekday:
        typeof weekday === 'number' && weekday >= 0 && weekday <= 6
          ? weekday
          : undefined,
      every:
        typeof weeks === 'number' && weeks >= 1 && weeks <= 52
          ? Math.round(weeks)
          : undefined,
      anchor: typeof anchor === 'string' && DATE.test(anchor) ? anchor : null,
      cap:
        typeof cap === 'number' && Number.isFinite(cap) && cap > 0
          ? Math.round(cap)
          : null,
      from: typeof from === 'string' && MONTH.test(from) ? from : null,
      day: typeof day === 'number' && day >= 1 && day <= 31 ? day : null,
      due: typeof due === 'string' && DATE.test(due) ? due : null,
      repeat:
        typeof every === 'number' &&
        every >= 1 &&
        (unit === 'month' || unit === 'year')
          ? { every: Math.round(every), unit }
          : null,
    };
  } catch {
    return null;
  }
}

type TemplateLike = {
  type: string;
  directive?: string;
  amount?: number;
  monthly?: number | null;
  limit?: { amount: number; period?: string } | null;
  period?: { period: string; amount: number };
  starting?: string;
  month?: string;
  annual?: boolean;
  repeat?: number;
};

/**
 * Turns the Actual templates GuapWise used to write into a target, so
 * budgets set up before GuapWise kept its own targets still show them.
 * Template amounts are in whole units; targets are in cents.
 */
export function targetFromTemplates(
  templates: ReadonlyArray<{ type: string }>,
): GwTarget | null {
  const usable = templates.filter(template => template.type !== 'error');
  if (usable.length !== 1) return null;
  // Only the fields read below matter; each is checked before use.
  const template = usable[0] as TemplateLike;
  const cents = (units: number | null | undefined) =>
    Math.round((units ?? 0) * 100);
  switch (template.type) {
    case 'simple':
      // "50 a month, up to 300": top up to 300, at most 50 a month.
      if (
        template.monthly != null &&
        template.limit &&
        (template.limit.period ?? 'monthly') === 'monthly'
      ) {
        return {
          cadence: 'monthly',
          amount: cents(template.limit.amount),
          mode: 'refill',
          day: null,
          cap: cents(template.monthly),
        };
      }
      if (template.monthly != null) {
        return {
          cadence: 'monthly',
          amount: cents(template.monthly),
          mode: 'set-aside',
          day: null,
        };
      }
      if (template.limit) {
        return {
          cadence: 'monthly',
          amount: cents(template.limit.amount),
          mode: 'refill',
          day: null,
        };
      }
      return null;
    case 'periodic': {
      if (template.period?.period !== 'week') return null;
      const every = Math.max(1, Math.round(template.period.amount ?? 1));
      const starting =
        template.starting && DATE.test(template.starting)
          ? template.starting
          : null;
      return {
        cadence: 'weekly',
        amount: cents(template.amount),
        mode: 'set-aside',
        weekday: starting ? monthUtils.parseDate(starting).getDay() : 0,
        ...(every > 1 && starting ? { every, anchor: starting } : {}),
      };
    }
    case 'by': {
      if (!template.month || !MONTH.test(template.month)) return null;
      const due = monthUtils.lastDayOfMonth(template.month);
      if (template.annual && (template.repeat ?? 1) === 1) {
        return {
          cadence: 'yearly',
          amount: cents(template.amount),
          mode: 'set-aside',
          due,
        };
      }
      return {
        cadence: 'custom',
        amount: cents(template.amount),
        mode: template.repeat ? 'set-aside' : 'balance',
        due,
        repeat: template.repeat
          ? {
              every: template.repeat,
              unit: template.annual ? 'year' : 'month',
            }
          : null,
      };
    }
    case 'goal':
      return {
        cadence: 'custom',
        amount: cents(template.amount),
        mode: 'balance',
        due: null,
      };
    default:
      return null;
  }
}
