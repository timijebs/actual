import {
  instalmentDates,
  laterInstalmentsRecurrence,
  payInNNote,
  readPayInNPlan,
  splitInstalments,
} from './guapwise-pay-in-n';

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
