import {
  findDuplicatePayees,
  readDifferentPayees,
} from './guapwise-duplicate-payees';

function suggest(names: string[], different: string[][] = []) {
  return findDuplicatePayees(
    names.map(name => ({ id: name, name })),
    different,
  ).map(group => group.map(({ name }) => name));
}

describe('payees that look like duplicates', () => {
  it('sees through capitals, accents, spaces and signs', () => {
    expect(suggest(['Café Bio', 'CAFE  BIO', 'Lidl'])).toEqual([
      ['Café Bio', 'CAFE  BIO'],
    ]);
    expect(suggest(['E.Leclerc', 'E Leclerc'])).toHaveLength(1);
    expect(suggest(['Mc Donalds', 'McDonalds'])).toHaveLength(1);
  });

  it("finds a shop in the bank's own text", () => {
    expect(
      suggest([
        'CARTE 12/11 MONOPRIX 1503 CB*9846',
        'Monoprix',
        'CB MONOPRIX TOULOUSE 03/12/26',
        'Carrefour',
        'PAYPAL *SPOTIFY',
        'Spotify',
      ]),
    ).toEqual([
      [
        'Monoprix',
        'CARTE 12/11 MONOPRIX 1503 CB*9846',
        'CB MONOPRIX TOULOUSE 03/12/26',
      ],
      ['Spotify', 'PAYPAL *SPOTIFY'],
    ]);
  });

  it('finds a town behind the name, and a typing mistake', () => {
    expect(suggest(['Monoprix', 'Monoprix Toulouse'])).toHaveLength(1);
    expect(suggest(['Carrefour', 'Carefour'])).toHaveLength(1);
    expect(suggest(['Netflix', 'Neftlix'])).toHaveLength(1);
  });

  it.each([
    [['Uber', 'Uber Eats']],
    [['Amazon', 'Amazon Prime']],
    [['Free', 'Free Mobile']],
    [['Loan 1', 'Loan 2']],
    [['Loan', 'Loan 2']],
    [['Smith, Ann', 'Smith, Bob']],
    [['Boulangerie', 'Boulangerie Paul', 'Boulangerie Ange']],
    [['Paul', 'Boulangerie Paul']],
    [['Revolut', 'To Ann Maria Example, sent from Revolut IBAN FR76123']],
    [['SNC A Z\\TOULOUSE\\ FR', 'CB VELO TOULOUSE 26/10/26']],
    [['Lidl', 'Aldi']],
    [['Marin', 'Martin']],
    [['C&A', 'CA']],
    // No Latin letters to read, so only the whole name counts
    [['Лента', 'Магнит']],
    [['', ' ']],
  ])('leaves %j alone', names => {
    expect(suggest(names)).toEqual([]);
  });

  it('matches other alphabets by the whole name', () => {
    expect(suggest(['Лента', 'ЛЕНТА'])).toHaveLength(1);
  });

  it('never suggests names again that were turned down', () => {
    const names = ['Monoprix', 'Monoprix Paris'];
    expect(suggest(names, [names])).toEqual([]);

    // A new name fits both, and doesn't bring the two together again
    const groups = suggest([...names, 'MONOPRIX'], [names]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toHaveLength(2);
    expect(groups[0]).toContain('MONOPRIX');
  });

  it('puts each payee in one group, and not too many together', () => {
    const names = Array.from({ length: 60 }, (_, i) => `CB LIDL ${1000 + i}`);
    const all = suggest(names).flat();
    expect(new Set(all).size).toBe(all.length);
    expect(Math.max(...suggest(names).map(({ length }) => length))).toBe(40);
  });

  it('is quick with thousands of names', () => {
    const syllables = ['ba', 'ko', 'li', 'mu', 'ne', 'ro', 'sa', 'ti', 'vu'];
    const names = Array.from({ length: 5000 }, (_, i) =>
      [i, i * 7 + 3, i * 13 + 1, Math.floor(i / 9), Math.floor(i / 81)]
        .map(n => syllables[n % 9])
        .join(''),
    );
    const start = performance.now();
    findDuplicatePayees(names.map((name, i) => ({ id: String(i), name })));
    expect(performance.now() - start).toBeLessThan(3000);
  });
});

describe('names that were turned down', () => {
  it('reads what is saved and passes over what is broken', () => {
    expect(
      readDifferentPayees({
        'guapwise-different-payees-1': '["a","b"]',
        'guapwise-different-payees-2': 'nonsense',
        'guapwise-different-payees-3': '',
        'guapwise-different-payees-4': '{"a":1}',
        dateFormat: '["c","d"]',
      }),
    ).toEqual([['a', 'b']]);
  });
});
