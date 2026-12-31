import {
  doMappingsFit,
  filterByStartDate,
  guessDateFormat,
  guessDelimiter,
  guessFieldMappings,
  parseCategoryFields,
  parseDate,
} from './utils';
import type { ImportTransaction } from './utils';

describe('Import transactions', () => {
  describe('guessing the date format', () => {
    it('looks at every date, not only the first', () => {
      const dates = ['01/12/2026', '05/12/2026', '20/11/2026'];
      expect(guessDateFormat(dates, 'MM/dd/yyyy')).toBe('dd mm yyyy');
    });

    it('settles a draw with the date format of the user', () => {
      const dates = ['01/12/2026', '05/12/2026'];
      expect(guessDateFormat(dates, 'dd/MM/yyyy')).toBe('dd mm yyyy');
      expect(guessDateFormat(dates, 'MM/dd/yyyy')).toBe('mm dd yyyy');
    });

    it.each(['dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd'])(
      'reads year-first and short years for %s users',
      userFormat => {
        expect(guessDateFormat(['2026-12-01'], userFormat)).toBe('yyyy mm dd');
        expect(guessDateFormat(['20261201'], userFormat)).toBe('yyyy mm dd');
        expect(guessDateFormat(['20/11/26', '31/12/26'], userFormat)).toBe(
          'dd mm yy',
        );
      },
    );

    it('says nothing when there is no date', () => {
      expect(guessDateFormat(['', null, 'abc'], 'dd/MM/yyyy')).toBe(null);
    });
  });

  describe('guessing the separator', () => {
    it('spots semicolons, also with decimal commas', () => {
      expect(
        guessDelimiter({ 'Date;Libellé;Montant': '01/12/2026;Loyer;-700' }),
      ).toBe(';');
    });

    it('leaves a normal file alone', () => {
      expect(
        guessDelimiter({ Date: '01/12/2026', Payee: 'A; B', Amount: '5' }),
      ).toBe(null);
    });
  });

  it('finds a comma when the last file had semicolons', () => {
    const line = { 'Date,Payee,Amount': '01/12/2026,Rent,-700' };
    expect(guessDelimiter(line, ';')).toBe(',');
    expect(guessDelimiter({ Memo: 'one, two, three' }, ',')).toBe(null);
  });

  it('only keeps the chosen columns when the file has them', () => {
    const chosen = { date: 'Date', payee: 'Libellé', amount: 'Montant' };
    expect(
      doMappingsFit(chosen, { Date: '', Libellé: '', Montant: '', Info: '' }),
    ).toBe(true);
    expect(doMappingsFit(chosen, { Date: '', Payee: '', Amount: '' })).toBe(
      false,
    );
    expect(
      doMappingsFit({ date: 'Date', payee: 'choose-field' }, { Date: '' }),
    ).toBe(true);
  });

  describe('guessing the columns', () => {
    it('knows the usual names', () => {
      expect(
        guessFieldMappings({
          Type: 'CARD_PAYMENT',
          'Completed Date': '2026-12-01',
          Description: 'Cinema',
          Amount: '-24.00',
          Balance: '100.00',
        }),
      ).toMatchObject({
        date: 'Completed Date',
        payee: 'Description',
        amount: 'Amount',
      });
    });

    it('uses two columns when money out and money in are apart', () => {
      expect(
        guessFieldMappings({
          Date: '01/12/2026',
          Libellé: 'Loyer',
          Débit: '700,00',
          Crédit: '',
        }),
      ).toMatchObject({
        payee: 'Libellé',
        amount: null,
        outflow: 'Débit',
        inflow: 'Crédit',
      });
    });

    it('reads the columns of a statement with remarks', () => {
      expect(
        guessFieldMappings({
          'Trans. Date': '2026-12-01',
          'Value Date': '2026-12-01',
          Reference: '0042',
          Debits: 'NGN5,000.00',
          Credits: '--',
          Balance: '45000',
          Remarks: 'Transfer to Ada',
        }),
      ).toMatchObject({
        date: 'Trans. Date',
        payee: 'Remarks',
        notes: 'Reference',
        amount: null,
        outflow: 'Debits',
        inflow: 'Credits',
      });
    });

    it('needs both halves of the amounts', () => {
      expect(
        guessFieldMappings({
          Date: '01/12/2026',
          Description: 'Bus',
          'Debit Amount': '500',
          'Credit Amount': '',
        }),
      ).toMatchObject({
        amount: null,
        outflow: 'Debit Amount',
        inflow: 'Credit Amount',
      });
      expect(
        guessFieldMappings({
          Date: '01/12/2026',
          Description: 'Bus',
          Amount: '-500',
          'Debit/Credit': '',
        }),
      ).toMatchObject({ amount: 'Amount' });
    });

    it('falls back to what the values look like', () => {
      expect(
        guessFieldMappings({ 0: '01/12/2026', 1: 'Rent', 2: '-700.00' }),
      ).toMatchObject({ date: '0', payee: '1', amount: '2' });
    });
  });

  describe('date parsing', () => {
    const invalidInputs: Array<{
      str: Parameters<typeof parseDate>[0];
      order: Parameters<typeof parseDate>[1];
    }> = [
      { str: '', order: 'yyyy mm dd' },
      { str: null, order: 'yyyy mm dd' },
      { str: 42, order: 'yyyy mm dd' },
      { str: {}, order: 'yyyy mm dd' },
      { str: [], order: 'yyyy mm dd' },
      { str: 'Decimal 24 2020', order: 'mm dd yyyy' },
      { str: '24 aDec 2020', order: 'dd mm yyyy' },
      { str: 'invalid', order: 'yyyy mm dd' },
      { str: '12 24 20', order: 'mm dd yyyy' },
      { str: '20 12 24', order: 'yyyy mm dd' },
      { str: '2020 12 24', order: 'yy mm dd' },
      { str: '12 24 2020', order: 'mm dd yy' },
      { str: '12 00 2020', order: 'mm dd yyyy' },
      { str: '12 32 2020', order: 'mm dd yyyy' },
      { str: '13 24 2020', order: 'mm dd yyyy' },
      { str: '00 24 2020', order: 'mm dd yyyy' },
      { str: '02 30 2020', order: 'mm dd yyyy' },
      { str: '04 31 2020', order: 'mm dd yyyy' },
      { str: '04 31 2020', order: 'mm dd yyyy' },
      { str: '06 31 2020', order: 'mm dd yyyy' },
      { str: '09 31 2020', order: 'mm dd yyyy' },
      { str: '11 31 2020', order: 'mm dd yyyy' },
      { str: '2046 31 2020', order: 'mm dd yyyy' },
      { str: '2011 31 2020', order: 'mm dd yy' },
      { str: '2020', order: 'mm dd yy' },
    ];

    it.each(invalidInputs)(
      'should not parse string `$str` with order `$order`',
      ({ str, order }) => {
        expect(parseDate(str, order)).toBe(null);
      },
    );

    const validInputs: Array<{
      order: Parameters<typeof parseDate>[1];
      cases: [Parameters<typeof parseDate>[0], ReturnType<typeof parseDate>][];
    }> = [
      {
        order: 'yyyy mm dd',
        cases: [
          ['2020 Dec 24', '2020-12-24'],
          ['2020 Dec. 24', '2020-12-24'],
          ['2020 December 24', '2020-12-24'],
          ['20201224', '2020-12-24'],
          ['2020 12 24', '2020-12-24'],
          ['2020-1-2', '2020-01-02'],
          ['2020-12-24', '2020-12-24'],
          ['2020/12/24', '2020-12-24'],
          [' 2020 / 12 / 24', '2020-12-24'],
          ['2020/12/24 ', '2020-12-24'],
          ['2020 12-24 ', '2020-12-24'],
          ['2023-01-19T02:36:52', '2023-01-19'],
        ],
      },
      {
        order: 'yy mm dd',
        cases: [
          ['20 Dec 24', '2020-12-24'],
          ['20 Dec. 24', '2020-12-24'],
          ['20 December 24', '2020-12-24'],
          ['201224', '2020-12-24'],
          ['20 12 24', '2020-12-24'],
          ['20-12-24', '2020-12-24'],
          ['20/12/24', '2020-12-24'],
          ['20/12/24', '2020-12-24'],
          ['20/12/24 ', '2020-12-24'],
          ['20/1/2 ', '2020-01-02'],
          ['20 12-24 ', '2020-12-24'],
        ],
      },
      {
        order: 'mm dd yyyy',
        cases: [
          ['Dec 24, 2020', '2020-12-24'],
          ['Dec. 24, 2020', '2020-12-24'],
          ['December 24, 2020', '2020-12-24'],
          ['Sept 6, 2026', '2026-09-06'],
          ['12242020', '2020-12-24'],
          ['1 24 2020', '2020-01-24'],
          ['01 24 2020', '2020-01-24'],
          ['12 24 2020 ', '2020-12-24'],
          ['12-24-2020', '2020-12-24'],
          ['12/24/2020', '2020-12-24'],
          [' 12/24/2020', '2020-12-24'],
          ['12/24/2020', '2020-12-24'],
          ['12 24-2020', '2020-12-24'],
        ],
      },
      {
        order: 'mm dd yy',
        cases: [
          ['Dec 24, 20', '2020-12-24'],
          ['Dec. 24, 20', '2020-12-24'],
          ['December 24, 20', '2020-12-24'],
          ['122420', '2020-12-24'],
          ['12 24 20 ', '2020-12-24'],
          ['12-24-20', '2020-12-24'],
          ['1-24-20', '2020-01-24'],
          ['01-24-20', '2020-01-24'],
          ['12/24/20', '2020-12-24'],
          [' 12/24/20', '2020-12-24'],
          ['12/24/20', '2020-12-24'],
          ['1/24/20', '2020-01-24'],
          ['12 24-20', '2020-12-24'],
        ],
      },
      {
        order: 'dd mm yyyy',
        cases: [
          ['24 Dec 2020', '2020-12-24'],
          ['24 Dec. 2020', '2020-12-24'],
          ['24 December 2020', '2020-12-24'],
          ['6 Sept 2026', '2026-09-06'],
          ['24122020', '2020-12-24'],
          ['24 12 2020 ', '2020-12-24'],
          ['2 12 2020', '2020-12-02'],
          ['02 12 2020 ', '2020-12-02'],
          ['24-12-2020', '2020-12-24'],
          ['02-12-2020', '2020-12-02'],
          ['24/12/2020', '2020-12-24'],
          [' 24/12/2020', '2020-12-24'],
          ['24/12/2020 ', '2020-12-24'],
          ['2/12/2020 ', '2020-12-02'],
          ['24-12 2020', '2020-12-24'],
        ],
      },
      {
        order: 'dd mm yy',
        cases: [
          ['24 Dec 20', '2020-12-24'],
          ['24 Dec. 20', '2020-12-24'],
          ['24 December 20', '2020-12-24'],
          ['06 Sept 26', '2026-09-06'],
          ['06 Sept. 26', '2026-09-06'],
          ['241220', '2020-12-24'],
          ['2412 20 ', '2020-12-24'],
          ['24-12-20', '2020-12-24'],
          ['2-12-20', '2020-12-02'],
          ['02-12-20', '2020-12-02'],
          ['24/12/20', '2020-12-24'],
          [' 24/12/20', '2020-12-24'],
          ['24/12/20 ', '2020-12-24'],
          ['2/12/20', '2020-12-02'],
          ['02/12/20', '2020-12-02'],
          ['24 12-20 ', '2020-12-24'],
        ],
      },
    ];

    describe.each(validInputs)(
      'should parse with order `$order`',
      ({ order, cases }) => {
        it.each(cases)('given input %j expects output %j', (input, output) => {
          const parsed = parseDate(input, order);

          expect(typeof parsed).toBe('string');
          expect(parsed).toBe(output);
        });
      },
    );
  });

  describe('filterByStartDate', () => {
    function makeTrans(
      overrides: Partial<ImportTransaction>,
    ): ImportTransaction {
      return {
        trx_id: '0',
        existing: false,
        ignored: false,
        selected: true,
        selected_merge: false,
        amount: 0,
        inflow: 0,
        outflow: 0,
        inOut: '',
        ...overrides,
      };
    }

    it('returns all transactions when startDate is empty', () => {
      const transactions = [
        makeTrans({ trx_id: '0', date: '2024-01-15' }),
        makeTrans({ trx_id: '1', date: '2024-02-20' }),
      ];
      const result = filterByStartDate(transactions, '', true, null, null);
      expect(result).toHaveLength(2);
    });

    it('filters out transactions before startDate for pre-parsed dates', () => {
      const transactions = [
        makeTrans({ trx_id: '0', date: '2024-01-15' }),
        makeTrans({ trx_id: '1', date: '2024-02-20' }),
        makeTrans({ trx_id: '2', date: '2024-03-01' }),
      ];
      const result = filterByStartDate(
        transactions,
        '2024-02-01',
        true,
        null,
        null,
      );
      expect(result).toHaveLength(2);
      expect(result.map(t => t.trx_id)).toEqual(['1', '2']);
    });

    it('includes transactions on the exact startDate', () => {
      const transactions = [makeTrans({ trx_id: '0', date: '2024-02-01' })];
      const result = filterByStartDate(
        transactions,
        '2024-02-01',
        true,
        null,
        null,
      );
      expect(result).toHaveLength(1);
    });

    it('keeps transactions with unparseable dates', () => {
      const transactions = [makeTrans({ trx_id: '0', date: 'invalid' })];
      const result = filterByStartDate(
        transactions,
        '2024-02-01',
        false,
        null,
        'mm dd yyyy',
      );
      expect(result).toHaveLength(1);
    });

    it('works with CSV dates requiring date format parsing', () => {
      const transactions = [
        makeTrans({ trx_id: '0', date: '01/15/2024' }),
        makeTrans({ trx_id: '1', date: '03/01/2024' }),
      ];
      const result = filterByStartDate(
        transactions,
        '2024-02-01',
        false,
        null,
        'mm dd yyyy',
      );
      expect(result).toHaveLength(1);
      expect(result[0].trx_id).toBe('1');
    });

    it('works with field mappings for CSV', () => {
      const transactions = [
        makeTrans({
          trx_id: '0',
          Date: '01/15/2024',
        } satisfies Partial<ImportTransaction>),
        makeTrans({
          trx_id: '1',
          Date: '03/01/2024',
        } satisfies Partial<ImportTransaction>),
      ];
      const fieldMappings = {
        date: 'Date',
        amount: null,
        payee: null,
        notes: null,
        inOut: null,
        category: null,
        outflow: null,
        inflow: null,
      };
      const result = filterByStartDate(
        transactions,
        '2024-02-01',
        false,
        fieldMappings,
        'mm dd yyyy',
      );
      expect(result).toHaveLength(1);
      expect(result[0].trx_id).toBe('1');
    });
  });

  describe('parseCategoryFields', () => {
    const categories = [
      { id: 'cat-income', name: 'Income' },
      { id: 'cat-deposits', name: 'Deposits' },
    ];

    it('returns the category id when CSV category text matches a category name', () => {
      expect(parseCategoryFields({ category: 'Deposits' }, categories)).toBe(
        'cat-deposits',
      );
    });

    it('returns null for unresolved CSV category text', () => {
      expect(
        parseCategoryFields({ category: 'Missing category' }, categories),
      ).toBeNull();
    });
  });
});
