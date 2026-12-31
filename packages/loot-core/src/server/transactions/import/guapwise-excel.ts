// GuapWise: reads the payments out of the Excel file a bank lets you
// download. Such a file is a statement to look at more than a list: a name
// and address above, totals below, and the payments somewhere in between.
//
// It reads .xlsx, and the web page or plain text many bank sites call ".xls".
// The real old .xls (before 2007) and files with a password are refused with
// a hint, never half read.
import { parse as parseCsv } from 'csv-parse/sync';
import { parseStringPromise, processors } from 'xml2js';

import { safeUnzip } from '#server/util/zip';

type Rows = string[][];
type Table = { headers: string[]; payments: string[][] };

/** Something to tell the person, as it is. */
export class ExcelError extends Error {}

const MB = 1024 * 1024;

export async function readExcelPayments(
  bytes: Uint8Array,
  decode: (bytes: Uint8Array) => string,
): Promise<Array<Record<string, string>>> {
  const sheets = await readSheets(bytes, decode);
  const tables = sheets.flatMap(rows => findPayments(rows) ?? []);
  if (tables.length === 0) {
    throw new ExcelError('No list of payments found in this file.');
  }
  // Some banks put each month on a sheet of its own
  const best = tables.reduce((most, table) =>
    table.payments.length > most.payments.length ? table : most,
  );
  const headers = best.headers.join('\n');
  return tables
    .filter(table => table.headers.join('\n') === headers)
    .flatMap(table => table.payments)
    .map(row =>
      Object.fromEntries(best.headers.map((name, i) => [name, row[i] ?? ''])),
    );
}

async function readSheets(
  bytes: Uint8Array,
  decode: (bytes: Uint8Array) => string,
): Promise<Rows[]> {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    return readWorkbook(bytes);
  }
  // The old .xls, or a file with a password: the same kind of container
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
    throw new ExcelError(
      'This Excel file is an old kind, or it has a password. Open it, save it as .xlsx without a password, and choose that one.',
    );
  }
  const text = decode(bytes);
  if (/<tr[\s>]/i.test(text)) {
    return [readWebPage(text)];
  }
  if (text.includes('\0')) {
    throw new ExcelError('This does not look like an Excel file.');
  }
  const delimiter = text.includes('\t') ? '\t' : ',';
  return [
    parseCsv(text, {
      bom: true,
      delimiter,
      trim: true,
      relax_column_count: true,
      relax_quotes: true,
      skip_empty_lines: true,
    }),
  ];
}

// ---- .xlsx ----

type Xml = { $?: Record<string, string>; _?: string } & {
  [tag: string]: Array<Xml | string> | undefined;
};

function isXml(node: Xml | string): node is Xml {
  return typeof node === 'object';
}
const children = (node: Xml | null | undefined, tag: string) =>
  (node?.[tag] ?? []).map(each => (isXml(each) ? each : ({ _: each } as Xml)));
const child = (node: Xml | null | undefined, tag: string) =>
  children(node, tag)[0] as Xml | undefined;

/** The text of a cell, also when parts of it are bold or coloured. */
function textOf(node: Xml | undefined): string {
  return [
    ...children(node, 't'),
    ...children(node, 'r').flatMap(run => children(run, 't')),
  ]
    .map(each => each._ ?? '')
    .join('');
}

async function readWorkbook(bytes: Uint8Array): Promise<Rows[]> {
  const files = safeUnzip(bytes, {
    maxArchiveSize: 50 * MB,
    maxEntrySize: 200 * MB,
    maxTotalUncompressedSize: 300 * MB,
  });
  const read = async (path: string): Promise<Xml | null> => {
    const file = files[path];
    return file
      ? parseStringPromise(new TextDecoder().decode(file), {
          explicitRoot: false,
          tagNameProcessors: [processors.stripPrefix],
        })
      : null;
  };

  const sharedTexts = children(await read('xl/sharedStrings.xml'), 'si').map(
    textOf,
  );
  const isDateStyle = dateStyles(await read('xl/styles.xml'));
  const workbook = await read('xl/workbook.xml');
  const startsIn1904 = /^(1|true)$/.test(
    child(workbook, 'workbookPr')?.$?.date1904 ?? '',
  );

  const paths = Object.keys(files)
    .filter(path => /^xl\/worksheets\/[^/]+\.xml$/.test(path))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (paths.length === 0) {
    throw new ExcelError('This does not look like an Excel file.');
  }

  const sheets: Rows[] = [];
  for (const path of paths) {
    const rows: Rows = [];
    for (const row of children(child(await read(path), 'sheetData'), 'row')) {
      const cells: string[] = [];
      for (const cell of children(row, 'c')) {
        const at = columnOf(cell.$?.r) ?? cells.length;
        cells[at] = valueOf(cell);
      }
      rows.push(Array.from(cells, value => (value ?? '').trim()));
    }
    sheets.push(rows);
  }
  return sheets;

  function valueOf(cell: Xml): string {
    const value = child(cell, 'v')?._ ?? '';
    switch (cell.$?.t) {
      case 's':
        return sharedTexts[Number(value)] ?? '';
      case 'inlineStr':
        return textOf(child(cell, 'is'));
      case 'str':
      case 'd':
        return value;
      case 'b':
      case 'e':
        return '';
      default:
        if (value === '') return '';
        return isDateStyle(Number(cell.$?.s ?? 0))
          ? dayOf(Number(value), startsIn1904)
          : numberOf(value);
    }
  }
}

/** "C12" is the third column: 2. */
function columnOf(reference: string | undefined) {
  const letters = reference?.match(/^[A-Z]+/)?.[0];
  if (!letters) return null;
  return (
    [...letters].reduce(
      (sum, letter) => sum * 26 + letter.charCodeAt(0) - 64,
      0,
    ) - 1
  );
}

/** Excel keeps 26.88 as 26.879999999999999. */
function numberOf(value: string) {
  const number = Number(value);
  if (!Number.isFinite(number) || Math.abs(number) > 1e15) return value;
  return Number.isInteger(number) ? String(number) : number.toFixed(2);
}

/** Excel counts days, from 1900 or on old Macs from 1904. */
function dayOf(value: number, startsIn1904: boolean) {
  const start = startsIn1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const day = new Date(start + Math.floor(value) * 86_400_000);
  return Number.isNaN(day.getTime()) ? '' : day.toISOString().slice(0, 10);
}

/** Which cell styles show their number as a date. */
function dateStyles(styles: Xml | null) {
  const custom = new Map(
    children(child(styles, 'numFmts'), 'numFmt').map(({ $ }) => [
      Number($?.numFmtId),
      $?.formatCode ?? '',
    ]),
  );
  const isDate = children(child(styles, 'cellXfs'), 'xf').map(({ $ }) => {
    const id = Number($?.numFmtId);
    const code = custom.get(id);
    return code != null
      ? // Without the words and colours a format can hold: "NGN" is no date
        /[dy]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''))
      : (id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36);
  });
  return (style: number) => isDate[style] ?? false;
}

// ---- A web page with the name of an Excel file ----

const ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function readWebPage(html: string): Rows {
  return [...html.matchAll(/<tr[\s>][\s\S]*?(?=<\/tr>|<tr[\s>]|$)/gi)].map(
    ([row]) =>
      [
        ...row.matchAll(
          /<t[dh](\s[^>]*)?>([\s\S]*?)(?=<\/t[dh]>|<t[dh][\s>]|$)/gi,
        ),
      ].flatMap(([, attributes = '', content]) => {
        const text = content
          .replace(/<[^>]*>/g, ' ')
          .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name: string) =>
            name.startsWith('#')
              ? characterOf(name)
              : (ENTITIES[name] ?? whole),
          )
          .replace(/\s+/g, ' ')
          .trim();
        const width = Number(
          attributes.match(/colspan\s*=\s*["']?(\d+)/i)?.[1],
        );
        return [
          text,
          ...Array(Math.min(Math.max(width || 1, 1), 50) - 1).fill(''),
        ];
      }),
  );
}

function characterOf(name: string) {
  const code = /^#x/i.test(name)
    ? parseInt(name.slice(2), 16)
    : parseInt(name.slice(1), 10);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
}

// ---- Where the payments are ----

const DATE = /date|datum|fecha/i;
const MONEY =
  /amount|montant|betrag|bedrag|importe|d[eé]bit|cr[eé]dit|withdraw|deposit|lodg|(money|paid) (in|out)|inflow|outflow/i;
const BALANCE = /balance|solde|saldo|total/i;

/** 01-Dec-2026, 1/12/26, 2026-12-01, Dec 1 2026 or 20261201. */
const looksLikeDate = (value: string) =>
  /^\d{8}$/.test(value) ||
  (/\d[^\d]+\d/.test(value) && /\d{1,4}[-/. ,]|[a-z]{3}/i.test(value));
const hasMoney = (value: string) => /[1-9]/.test(value);

/** The line that names the columns is the one with most payments under it. */
function findPayments(rows: Rows): Table | null {
  let best: Table | null = null;
  rows.forEach((names, at) => {
    const date = names.findIndex(name => name.length < 40 && DATE.test(name));
    const money = names.flatMap((name, i) =>
      i !== date &&
      name.length < 40 &&
      MONEY.test(name) &&
      !BALANCE.test(name) &&
      !DATE.test(name)
        ? [i]
        : [],
    );
    if (date === -1 || money.length === 0) return;

    let lastDate = '';
    const payments = rows.slice(at + 1).flatMap(row => {
      if (!money.some(i => hasMoney(row[i] ?? ''))) return [];
      const day = row[date] ?? '';
      if (looksLikeDate(day)) {
        lastDate = day;
        return [row];
      }
      // Several payments on one day, with the day written once
      const words = row.filter((_, i) => i !== date && !money.includes(i));
      const isPayment =
        day === '' &&
        lastDate !== '' &&
        words.some(word => /[a-z]/i.test(word)) &&
        !words.some(word => BALANCE.test(word));
      return isPayment
        ? [row.map((value, i) => (i === date ? lastDate : value))]
        : [];
    });
    if (payments.length > (best?.payments.length ?? 0)) {
      best = keepFilledColumns(names, payments);
    }
  });
  return best;
}

/** Leaves out empty columns, and gives every other one a name of its own. */
function keepFilledColumns(names: string[], payments: Rows): Table {
  const width = Math.max(names.length, ...payments.map(row => row.length));
  const kept = Array.from({ length: width }, (_, i) => i).filter(
    i => names[i] || payments.some(row => row[i]),
  );
  const headers: string[] = [];
  for (const i of kept) {
    const name = names[i]?.replace(/\s+/g, ' ') || `Column ${i + 1}`;
    headers.push(headers.includes(name) ? `${name} (${i + 1})` : name);
  }
  return {
    headers,
    payments: payments.map(row => kept.map(i => row[i] ?? '')),
  };
}
