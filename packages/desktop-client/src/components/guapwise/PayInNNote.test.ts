import { splitPayInNNote } from './PayInNNote';

describe('splitPayInNNote', () => {
  it('finds the plan part of a note', () => {
    expect(splitPayInNNote('Pay in 3 · Zalando · 1/3')).toEqual({
      before: '',
      plan: 'Pay in 3 · Zalando · 1/3',
      after: '',
    });
    expect(splitPayInNNote('Shoes #green · Pay in 4 · Fnac · 2-3/4')).toEqual({
      before: 'Shoes #green',
      plan: 'Pay in 4 · Fnac · 2-3/4',
      after: '',
    });
    expect(splitPayInNNote('Pay in 3 · Zalando · paid off')?.plan).toBe(
      'Pay in 3 · Zalando · paid off',
    );
    expect(splitPayInNNote('Pay in 3 · Zalando')?.plan).toBe(
      'Pay in 3 · Zalando',
    );
    expect(splitPayInNNote('Groceries')).toBeNull();
  });
});
