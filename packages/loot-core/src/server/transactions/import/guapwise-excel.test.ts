import { zipSync } from 'fflate';

import { readExcelPayments } from './guapwise-excel';

const testGlobal = global as unknown as {
  restoreDateNow: () => void;
  restoreFakeDateNow: () => void;
};
// The zip writer refuses the tests' clock, which is before 1980
beforeAll(() => testGlobal.restoreDateNow());
afterAll(() => testGlobal.restoreFakeDateNow());

const utf8 = (text: string) => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const read = (bytes: Uint8Array) => readExcelPayments(bytes, decode);

/** A date cell: Excel counts days, and only the style says it is a date. */
const day = (serial: number) => ({ day: serial });
type Cell = string | number | { day: number } | null;

function workbook(...sheets: Cell[][][]) {
  const texts: string[] = [];
  const cell = (value: Cell, row: number, column: number) => {
    if (value === null) return '';
    const at = `${String.fromCharCode(65 + column)}${row + 1}`;
    if (typeof value === 'number') return `<c r="${at}"><v>${value}</v></c>`;
    if (typeof value === 'object') {
      return `<c r="${at}" s="1"><v>${value.day}</v></c>`;
    }
    texts.push(value);
    return `<c r="${at}" t="s"><v>${texts.length - 1}</v></c>`;
  };
  const xml = '<?xml version="1.0" encoding="UTF-8"?>';
  const main =
    'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const files = Object.fromEntries(
    sheets.map((rows, i) => [
      `xl/worksheets/sheet${i + 1}.xml`,
      utf8(
        `${xml}<worksheet ${main}><sheetData>${rows
          .map(
            (cells, row) =>
              `<row r="${row + 1}">${cells
                .map((value, column) => cell(value, row, column))
                .join('')}</row>`,
          )
          .join('')}</sheetData></worksheet>`,
      ),
    ]),
  );
  return zipSync({
    ...files,
    'xl/workbook.xml': utf8(`${xml}<workbook ${main}><workbookPr/></workbook>`),
    'xl/styles.xml': utf8(
      `${xml}<styleSheet ${main}><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\-mmm\\-yyyy"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>`,
    ),
    'xl/sharedStrings.xml': utf8(
      `${xml}<sst ${main}>${texts
        .map(text =>
          // Half in bold, as a bank might
          text.startsWith('*')
            ? `<si><r><t>${text.slice(1, 3)}</t></r><r><rPr><b/></rPr><t xml:space="preserve">${text.slice(3)}</t></r></si>`
            : `<si><t>${text}</t></si>`,
        )
        .join('')}</sst>`,
    ),
  });
}

describe('an Excel statement', () => {
  it('gives the payments, without the name above and the totals below', async () => {
    const file = workbook([
      ['Statement of account', null, null, null],
      ['Opening balance', 50000, 'Total debit', 5026.88],
      [null],
      ['Trans. Date', 'Value Date', 'Debits', 'Credits', 'Balance', 'Remarks'],
      [day(46357), day(46357), null, null, 50000, 'Opening balance'],
      [day(46357), day(46358), 5000, null, 45000, 'Transfer to Ada'],
      [day(46358), day(46358), 26.879999999999999, 0, 44973.12, '*Bank charge'],
      [day(46360), day(46360), null, 480000, 524973.12, 'Salary'],
      ['Total', null, 5026.88, 480000, null, null],
    ]);
    expect(await read(file)).toEqual([
      {
        'Trans. Date': '2026-12-01',
        'Value Date': '2026-12-02',
        Debits: '5000',
        Credits: '',
        Balance: '45000',
        Remarks: 'Transfer to Ada',
      },
      expect.objectContaining({ Debits: '26.88', Remarks: 'Bank charge' }),
      expect.objectContaining({ Credits: '480000', Remarks: 'Salary' }),
    ]);
  });

  it('puts the months together when each has its own sheet', async () => {
    const names = ['Date', 'Description', 'Amount'];
    const file = workbook(
      [['Summary'], ['Made up']],
      [names, ['01/11/2026', 'Bus', '-₦500.00']],
      [names, ['01/12/2026', 'Fuel', '-₦9,000.00'], ['', 'Bread', -1200]],
    );
    expect(await read(file)).toEqual([
      { Date: '01/11/2026', Description: 'Bus', Amount: '-₦500.00' },
      { Date: '01/12/2026', Description: 'Fuel', Amount: '-₦9,000.00' },
      // The day is written once, for all its payments
      { Date: '01/12/2026', Description: 'Bread', Amount: '-1200' },
    ]);
  });

  it('reads the web page many banks call .xls', async () => {
    const page = `<html><body><table>
      <tr><td colspan="4">Account&nbsp;statement</td></tr>
      <tr><th>Date</th><th>Narration</th><th>Withdrawals</th><th>Lodgements</th></tr>
      <tr><td>01-Dec-2026</td><td>POS &amp; web <b>Jumia</b></td><td>12,500.00</td><td></td></tr>
      <tr><td>02-Dec-2026</td><td>Refund</td><td>&#160;</td><td>3,000.00</td></tr>
    </table></body></html>`;
    expect(await read(utf8(page))).toEqual([
      {
        Date: '01-Dec-2026',
        Narration: 'POS & web Jumia',
        Withdrawals: '12,500.00',
        Lodgements: '',
      },
      {
        Date: '02-Dec-2026',
        Narration: 'Refund',
        Withdrawals: '',
        Lodgements: '3,000.00',
      },
    ]);
  });

  it('reads plain text called .xls', async () => {
    const text = 'Date\tDetails\tAmount\n01/12/2026\tBus\t-500\n';
    expect(await read(utf8(text))).toEqual([
      { Date: '01/12/2026', Details: 'Bus', Amount: '-500' },
    ]);
  });

  it('says what to do with an old or locked file, and with one without payments', async () => {
    const old = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]);
    await expect(read(old)).rejects.toThrow('save it as .xlsx');
    await expect(read(workbook([['Hello'], ['World']]))).rejects.toThrow(
      'No list of payments',
    );
    await expect(read(new Uint8Array([1, 0, 2]))).rejects.toThrow(
      'does not look like an Excel file',
    );
  });
});
