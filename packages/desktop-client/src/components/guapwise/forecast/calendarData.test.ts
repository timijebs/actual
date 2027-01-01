import type { Outlook } from '@actual-app/core/server/forecast/guapwise-outlook';
import { describe, expect, it } from 'vitest';

import { buildCalendar, monthGrid, targetDueDays } from './calendarData';

const account = (id: string, name: string) => ({
  id,
  name,
  balance: 0,
  lowest: { date: '2026-12-19', balance: 0 },
  firstBelowZero: null,
});

function outlook(): Outlook {
  return {
    startDate: '2026-12-19',
    endDate: '2027-01-19',
    accounts: [
      account('a', 'LCL'),
      account('b', 'Revolut'),
      account('e', 'Expected money'),
    ],
    rows: [
      {
        date: '2026-12-19',
        balances: { a: 50000, b: 10000, e: 0 },
        moves: [],
      },
      {
        date: '2026-12-24',
        balances: { a: 48000, b: 10000, e: 0 },
        moves: [
          {
            name: 'Phone',
            amount: -2000,
            accountId: 'a',
            scheduleId: 's1',
          },
        ],
      },
      {
        date: '2026-12-28',
        balances: { a: 38000, b: -2000, e: 150000 },
        moves: [
          // A transfer between the two accounts cancels out
          {
            name: 'Top up',
            amount: -10000,
            accountId: 'a',
            scheduleId: 's2',
            isTransfer: true,
          },
          {
            name: 'Top up',
            amount: 10000,
            accountId: 'b',
            scheduleId: 's2',
            isTransfer: true,
          },
          { name: null, amount: 150000, accountId: 'e' },
        ],
      },
    ],
  };
}

describe('monthGrid', () => {
  it('covers whole weeks from Monday', () => {
    const days = monthGrid('2026-12');
    // 1 December 2026 is a Tuesday
    expect(days[0]).toBe('2026-11-30');
    expect(days[days.length - 1]).toBe('2027-01-03');
    expect(days.length % 7).toBe(0);
  });

  it('starts on the day chosen in Settings', () => {
    const days = monthGrid('2026-12', 0);
    expect(days[0]).toBe('2026-11-29');
    expect(days[days.length - 1]).toBe('2027-01-02');
  });
});

describe('targetDueDays', () => {
  it('puts a monthly target on its day, clamped to the month', () => {
    expect(
      targetDueDays(
        { cadence: 'monthly', amount: 100, mode: 'set-aside', day: 31 },
        '2027-02',
      ),
    ).toEqual(['2027-02-28']);
  });

  it('leaves out monthly targets due at the end of the month', () => {
    expect(
      targetDueDays(
        { cadence: 'monthly', amount: 100, mode: 'set-aside', day: null },
        '2027-02',
      ),
    ).toEqual([]);
  });

  it('repeats a yearly due date', () => {
    const target = {
      cadence: 'yearly' as const,
      amount: 100,
      mode: 'set-aside' as const,
      due: '2026-03-15',
    };
    expect(targetDueDays(target, '2027-03')).toEqual(['2027-03-15']);
    expect(targetDueDays(target, '2027-04')).toEqual([]);
  });
});

describe('buildCalendar', () => {
  it('shows bills, expected money and targets with the evening balance', () => {
    const weeks = buildCalendar({
      outlook: outlook(),
      month: '2026-12',
      accountIds: null,
      targets: [
        {
          categoryId: 'c1',
          name: 'Rent',
          targets: [
            { cadence: 'monthly', amount: 42000, mode: 'set-aside', day: 26 },
          ],
        },
        {
          // Saves for the phone bill, already on the 24th
          categoryId: 'c2',
          name: 'Phone',
          targets: [
            { cadence: 'monthly', amount: 2000, mode: 'set-aside', day: 22 },
          ],
        },
      ],
      today: '2026-12-19',
    });
    const days = weeks.flat();
    const day = (date: string) => days.find(each => each.date === date)!;

    expect(day('2026-12-24').chips).toMatchObject([
      { kind: 'bill', name: 'Phone', amount: -2000, scheduleId: 's1' },
    ]);
    expect(day('2026-12-24').evening).toBe(58000);

    // The transfer is gone; the expected money stays, not clickable
    expect(day('2026-12-28').chips).toMatchObject([
      { kind: 'income', amount: 150000, scheduleId: null },
    ]);
    expect(day('2026-12-28').evening).toBe(186000);
    expect(day('2026-12-28').short).toEqual(['Revolut']);
    expect(day('2026-12-24').short).toEqual([]);

    // A target on the 26th: the evening comes from the 24th
    expect(day('2026-12-26').chips).toMatchObject([
      { kind: 'target', name: 'Rent', amount: 42000 },
    ]);
    expect(day('2026-12-26').evening).toBe(58000);

    expect(day('2026-12-22').chips).toEqual([]);
    expect(day('2026-12-20').evening).toBeNull();
    expect(day('2026-12-01').isPast).toBe(true);
  });

  it('leaves out a target that is paused this month', () => {
    const targetsOn = (pausedIds: string[]) =>
      buildCalendar({
        outlook: outlook(),
        month: '2026-12',
        accountIds: null,
        targets: [
          {
            categoryId: 'c1',
            name: 'Haircut',
            targets: [
              { cadence: 'monthly', amount: 2500, mode: 'set-aside', day: 26 },
            ],
          },
        ],
        pausedIds,
        today: '2026-12-19',
      })
        .flat()
        .flatMap(day => day.chips)
        .filter(chip => chip.kind === 'target');
    expect(targetsOn(['c1'])).toEqual([]);
    expect(targetsOn(['c2'])).toMatchObject([{ name: 'Haircut' }]);
  });

  it('knows a target saves for a bill early next month', () => {
    const next = outlook();
    next.rows.push({
      date: '2027-01-01',
      balances: { a: -4000, b: -2000, e: 150000 },
      moves: [
        { name: 'Rent', amount: -42000, accountId: 'a', scheduleId: 's3' },
      ],
    });
    const chipsOf = (amount: number) =>
      buildCalendar({
        outlook: next,
        month: '2026-12',
        accountIds: null,
        targets: [
          {
            categoryId: 'c1',
            name: 'Rent',
            targets: [
              { cadence: 'monthly', amount, mode: 'set-aside', day: 30 },
            ],
          },
        ],
        today: '2026-12-19',
      })
        .flat()
        .find(day => day.date === '2026-12-30')!.chips;
    expect(chipsOf(42000)).toEqual([]);
    expect(chipsOf(30000)).toMatchObject([{ kind: 'target' }]);
  });

  it('keeps a transfer that leaves the chosen accounts', () => {
    const days = buildCalendar({
      outlook: outlook(),
      month: '2026-12',
      accountIds: ['a'],
      targets: [],
      today: '2026-12-19',
    }).flat();
    const day = days.find(each => each.date === '2026-12-28')!;
    expect(day.chips).toMatchObject([{ name: 'Top up', amount: -10000 }]);
    expect(day.evening).toBe(38000);
  });
});
