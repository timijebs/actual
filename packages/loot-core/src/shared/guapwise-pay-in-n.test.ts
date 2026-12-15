import {
  instalmentDates,
  laterInstalmentsRecurrence,
  payInNByCategory,
  payInNNote,
  readPayInNPlan,
  splitInstalments,
} from './guapwise-pay-in-n';
import type { PayInNPlan } from './guapwise-pay-in-n';

describe('Pay in N maths', () => {
  it('splits evenly, with leftover cents on the first instalment', () => {
    expect(splitInstalments(12000, 3)).toEqual([4000, 4000, 4000]);
    expect(splitInstalments(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(splitInstalments(10001, 4)).toEqual([2501, 2500, 2500, 2500]);
  });

  it('keeps a first payment the bank already took', () => {
    expect(splitInstalments(12000, 3, 4000)).toEqual([4000, 4000, 4000]);
    expect(splitInstalments(10000, 4, 2600)).toEqual([2600, 2468, 2466, 2466]);
  });

  it('refuses impossible plans', () => {
    expect(() => splitInstalments(0, 3)).toThrow();
    expect(() => splitInstalments(12000, 1)).toThrow();
    expect(() => splitInstalments(12000, 3, 12000)).toThrow();
    expect(() => splitInstalments(12000, 3, [4000, 4000, 4000])).toThrow();
  });

  it('keeps several payments already made', () => {
    expect(splitInstalments(2829, 3, [943, 943])).toEqual([943, 943, 943]);
    expect(splitInstalments(10000, 4, [2500, 2600])).toEqual([
      2500, 2600, 2450, 2450,
    ]);
    // Two instalments with the first paid leaves one.
    expect(splitInstalments(5000, 2, 2000)).toEqual([2000, 3000]);
  });

  it('dates each instalment', () => {
    expect(instalmentDates('2026-12-06', 3, 'month')).toEqual([
      '2026-12-06',
      '2027-01-06',
      '2027-02-06',
    ]);
    expect(instalmentDates('2026-01-31', 3, 'month')).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
    ]);
    expect(instalmentDates('2026-12-06', 3, '2-weeks')).toEqual([
      '2026-12-06',
      '2026-12-20',
      '2027-01-03',
    ]);
    expect(instalmentDates('2026-12-06', 2, '30-days')).toEqual([
      '2026-12-06',
      '2027-01-05',
    ]);
  });

  it('builds the schedule for the later instalments', () => {
    expect(laterInstalmentsRecurrence('2026-12-06', 4, 'month')).toMatchObject({
      start: '2027-01-06',
      frequency: 'monthly',
      interval: 1,
      endMode: 'after_n_occurrences',
      endOccurrences: 3,
    });
    expect(
      laterInstalmentsRecurrence('2026-12-06', 3, '30-days'),
    ).toMatchObject({ frequency: 'daily', interval: 30, endOccurrences: 2 });
    // Two of three already paid: only the third is left.
    expect(
      laterInstalmentsRecurrence('2026-11-01', 3, 'month', 2),
    ).toMatchObject({ start: '2027-01-01', endOccurrences: 1 });
  });

  it('reads saved plans and notes', () => {
    expect(readPayInNPlan('')).toBeNull();
    expect(readPayInNPlan('not json')).toBeNull();
    expect(readPayInNPlan('{"version":1,"shop":"Zalando"}')).toMatchObject({
      shop: 'Zalando',
    });
    expect(payInNNote({ count: 3, shop: 'Zalando' }, 2)).toBe(
      'Pay in 3 · Zalando · 2/3',
    );
  });
});

describe('Pay in N in the month', () => {
  const plan: PayInNPlan = {
    version: 1,
    shop: 'Headphones',
    provider: 'Klarna',
    total: 18000,
    count: 4,
    every: 'month',
    amounts: [4500, 4500, 4500, 4500],
    dates: ['2026-11-18', '2026-12-18', '2027-01-18', '2027-02-18'],
    bankAccount: 'bank',
    payLaterAccount: 'later',
    category: 'shopping',
    purchaseId: 'purchase',
    firstPaymentId: 'first',
  };
  const status = (paidCount: number) => ({
    id: 'p1',
    plan,
    paidCount,
    paidAmount: 4500 * paidCount,
    leftAmount: 18000 - 4500 * paidCount,
    nextDate: plan.dates[paidCount] ?? null,
    nextAmount: paidCount < 4 ? 4500 : null,
    completed: paidCount >= 4,
  });

  it('counts an unpaid instalment in the month it is due', () => {
    const byCat = payInNByCategory(
      [status(1)],
      [{ planId: 'p1', date: '2026-11-18', amount: 4500 }],
      '2026-12',
      '2026-12-10',
    );
    expect(byCat.get('shopping')).toMatchObject({
      month: 4500,
      upcoming: 4500,
      items: [{ n: 2, date: '2026-12-18', paid: false }],
    });
  });

  it('counts a paid instalment in the month it was paid, not again when due', () => {
    // January's instalment paid early, on 20 December.
    const payments = [
      { planId: 'p1', date: '2026-11-18', amount: 4500 },
      { planId: 'p1', date: '2026-12-18', amount: 4500 },
      { planId: 'p1', date: '2026-12-20', amount: 4500 },
    ];
    const dec = payInNByCategory(
      [status(3)],
      payments,
      '2026-12',
      '2026-12-21',
    );
    expect(dec.get('shopping')).toMatchObject({ month: 9000, upcoming: 0 });
    const jan = payInNByCategory(
      [status(3)],
      payments,
      '2027-01',
      '2026-12-21',
    );
    expect(jan.get('shopping')).toBeUndefined();
    const feb = payInNByCategory(
      [status(3)],
      payments,
      '2027-02',
      '2026-12-21',
    );
    expect(feb.get('shopping')).toMatchObject({ month: 4500, upcoming: 4500 });
  });

  it('keeps a late instalment in the current month until it is paid', () => {
    const byCat = payInNByCategory([status(1)], [], '2027-01', '2027-01-05');
    expect(byCat.get('shopping')).toMatchObject({
      month: 9000,
      upcoming: 9000,
    });
    // Past months only show what was paid.
    expect(
      payInNByCategory([status(1)], [], '2026-12', '2027-01-05').size,
    ).toBe(0);
  });

  it('skips plans without a category', () => {
    const noCategory = { ...status(1), plan: { ...plan, category: null } };
    expect(
      payInNByCategory([noCategory], [], '2026-12', '2026-12-01').size,
    ).toBe(0);
  });
});
