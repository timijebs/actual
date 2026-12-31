import type { ImportTransaction } from '#components/modals/ImportTransactionsModal/utils';

import { importStateOf, looksMisread, readImportRow } from './ImportPreview';
import type { ImportReading } from './ImportPreview';

const flags = {
  existing: false,
  ignored: false,
  selected: true,
  selected_merge: false,
};

function fileRow(values: Record<string, string>) {
  return { trx_id: '0', ...flags, ...values } as unknown as ImportTransaction;
}

const reading: ImportReading = {
  fieldMappings: {
    date: 'Date',
    amount: 'Montant',
    payee: 'Libellé',
    notes: null,
    inOut: null,
    category: null,
    outflow: null,
    inflow: null,
  },
  parseDateFormat: 'dd mm yyyy',
  isDateRaw: true,
  splitMode: false,
  inOutMode: false,
  outValue: '',
  flipAmount: false,
  multiplierAmount: '',
};

describe('importStateOf', () => {
  it('says what happens to each payment', () => {
    expect(importStateOf(flags)).toBe('new');
    expect(importStateOf({ ...flags, selected: false })).toBe('left-out');
    expect(importStateOf({ ...flags, tombstone: true })).toBe(
      'deleted-by-rule',
    );
  });

  it('knows payments that are already there', () => {
    const known = { ...flags, existing: true, ignored: true };
    expect(importStateOf({ ...known, selected: false })).toBe('known');
    expect(importStateOf(known)).toBe('again');
  });

  it('follows the three choices for a payment that would be updated', () => {
    const match = { ...flags, existing: true };
    expect(importStateOf({ ...match, selected_merge: true })).toBe('updates');
    expect(importStateOf(match)).toBe('again');
    expect(importStateOf({ ...match, selected: false })).toBe('left-out');
  });
});

describe('reading a file', () => {
  const row = fileRow({
    Date: '05/12/2026',
    Montant: '-12,50',
    Libellé: 'Boulangerie',
  });

  it('uses the chosen columns and date order', () => {
    const { mapped, date, amount } = readImportRow(row, reading);
    expect(mapped.payee_name).toBe('Boulangerie');
    expect(date).toBe('2026-12-05');
    expect(amount).toBe(-12.5);
    expect(looksMisread([row], reading)).toBe(false);
  });

  it('notices dates that do not fit and amounts that are not there', () => {
    const late = fileRow({ Date: '25/12/2026', Montant: '-1', Libellé: 'A' });
    expect(
      looksMisread([late], { ...reading, parseDateFormat: 'mm dd yyyy' }),
    ).toBe(true);
    const empty = fileRow({ Date: '25/12/2026', Montant: '', Libellé: 'A' });
    expect(looksMisread([empty], reading)).toBe(true);
    expect(looksMisread([], reading)).toBe(false);
  });
});
