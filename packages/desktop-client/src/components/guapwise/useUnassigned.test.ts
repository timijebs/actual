import { addUpUnassigned } from './useUnassigned';

vi.mock('@actual-app/core/shared/months', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  currentMonth: () => '2026-12',
}));

describe('addUpUnassigned', () => {
  it('waits until every month has reported', () => {
    expect(addUpUnassigned('2027-01', { 'budget202701!to-budget': 5 })).toBe(
      null,
    );
  });

  it('counts money assigned in later months', () => {
    expect(
      addUpUnassigned('2027-02', {
        'budget202702!to-budget': 29992,
        'budget202701!last-month-overspent': 0,
        'budget202702!last-month-overspent': 0,
      }),
    ).toBe(29992);
  });

  it('leaves out overspending of this month and later ones', () => {
    expect(
      addUpUnassigned('2027-02', {
        'budget202702!to-budget': 9000,
        'budget202701!last-month-overspent': -1000,
        'budget202702!last-month-overspent': -500,
      }),
    ).toBe(10500);
  });

  it('is the last month itself when the budget ends this month', () => {
    expect(addUpUnassigned('2026-12', { 'budget202612!to-budget': -250 })).toBe(
      -250,
    );
  });
});
