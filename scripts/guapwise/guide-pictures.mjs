#!/usr/bin/env node
// Takes the pictures for guapwise.eu/guides again, from the demo budget on
// 14 January 2027 (the day the home page's pictures were taken).
//
//   1. yarn build:browser --skip-translations
//   2. PORT=3001 node packages/desktop-client/bin/serve-build.mjs &
//   3. node scripts/guapwise/guide-pictures.mjs            all of them
//      node scripts/guapwise/guide-pictures.mjs targets    only some
//
// What each one shows is in packages/desktop-client/src/components/guapwise/
// guides/websitePages.ts and in the folder of the same name beside it.
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// oxlint-disable-next-line actual/no-extraneous-dependencies
import { chromium } from '@playwright/test';
// oxlint-disable-next-line actual/no-extraneous-dependencies
import sharp from 'sharp';

const APP_URL = process.env.GW_URL ?? 'http://localhost:3001/';
const CHROMIUM = process.env.GW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const folder = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../home-page/guides/pictures',
);
mkdirSync(folder, { recursive: true });

// The clock stands at the same morning every time, in the page and in the
// worker that does the sums
const clock = `(() => {
  if (globalThis.__clock) return;
  globalThis.__clock = true;
  const Real = Date;
  const ahead = ${new Date('2027-01-14T10:00:00').getTime() - Date.now()};
  globalThis.Date = class extends Real {
    constructor(...given) {
      if (given.length > 0) super(...given);
      else super(Real.now() + ahead);
    }
    static now() {
      return Real.now() + ahead;
    }
  };
})();\n`;

async function openDemo(browser, options) {
  const context = await browser.newContext({
    deviceScaleFactor: 2,
    serviceWorkers: 'block',
    locale: 'en-GB',
    ...options,
  });
  await context.addInitScript(clock);
  await context.route(/kcab\.worker.*\.js$/, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: clock + (await response.text()) });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  await page.goto(`${APP_URL}?demo`);
  await page
    .getByRole('button', { name: 'Let me look around' })
    .click({ timeout: 60_000 });
  // The demo's own guide would be in the picture
  const skip = page
    .getByRole('region', { name: 'Demo' })
    .getByRole('button', { name: 'Skip' });
  await skip.waitFor();
  while (await skip.isVisible()) {
    await skip.click();
    await page.waitForTimeout(250);
  }
  await page.addStyleTag({
    content:
      '[role="region"][aria-label="Demo"], section[aria-label="Demo"] { display: none !important }',
  });
  return page;
}

const button = (page, name) => page.getByRole('button', { name }).first();
const go = async (page, to) => {
  await page.evaluate(path => window.__navigate?.(path), to);
  await page.waitForTimeout(1200);
};

/** The part of the screen around these things, with some air. */
async function around(page, things, air = 16) {
  await page.waitForTimeout(600);
  const boxes = [];
  for (const thing of things) boxes.push(await thing.boundingBox());
  const { width, height } = page.viewportSize();
  const x = Math.max(0, Math.min(...boxes.map(box => box.x)) - air);
  const y = Math.max(0, Math.min(...boxes.map(box => box.y)) - air);
  const right = Math.max(...boxes.map(box => box.x + box.width)) + air;
  const bottom = Math.max(...boxes.map(box => box.y + box.height)) + air;
  return {
    x,
    y,
    width: Math.min(width, right) - x,
    height: Math.min(height, bottom) - y,
  };
}

const row = (page, name) =>
  page.locator('[data-guide="category-row"]', { hasText: name }).first();
async function choose(page, select, name) {
  const option = select.locator('option', { hasText: name }).first();
  await select.selectOption(await option.getAttribute('value'));
}
async function openAccount(page, name) {
  await go(page, '/accounts');
  await button(page, 'Switch account').click();
  await button(page, new RegExp(`^${name}`)).click();
  await page.waitForTimeout(900);
}
/** Ticks a payment in the list. */
const pick = (page, payee) =>
  page
    .getByTestId('transaction-table')
    .getByTestId('row')
    .filter({ hasText: payee })
    .first()
    .getByTestId('select')
    .click();
async function spend(page, amount, payee, category) {
  await button(page, 'Add a payment').click();
  const form = page.getByRole('form', { name: 'Add a transaction' });
  await form.getByLabel('Amount').fill(amount);
  await form.getByLabel('Paid to').fill(payee);
  await choose(page, form.getByLabel('Category'), category);
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await page.waitForTimeout(1500);
}
const dialog = page => page.getByRole('dialog').last();

// Each one starts on Budget and returns what to cut out, or nothing for the
// whole screen
const LAPTOP = {
  budget: async () => undefined,
  purposes: async page =>
    around(page, [row(page, 'Groceries'), row(page, 'Clothes')], 8),
  assign: async page => {
    await button(page, /^Assign$/).click();
    return around(page, [
      page.locator('[data-guide="unassigned"]').first(),
      dialog(page),
    ]);
  },
  move: async page => {
    await button(page, /^Move money for .*Eating out/).click();
    await page.getByLabel('Move', { exact: true }).fill('20');
    await choose(
      page,
      page.locator('[data-guide="move-form"] select'),
      'Clothes',
    );
    return around(page, [row(page, 'Groceries'), dialog(page)]);
  },
  overspent: async page => {
    await spend(page, '260', 'Concert hall', 'Films');
    await button(page, /^Move money for .*Films/).click();
    await choose(
      page,
      page.locator('[data-guide="move-form"] select'),
      'Groceries',
    );
    return around(page, [row(page, 'Groceries'), dialog(page)]);
  },
  target: async page => {
    await row(page, 'Lisbon').click();
    await page.waitForTimeout(500);
    return { x: 1030, y: 100, width: 400, height: 790 };
  },
  'target-form': async page => {
    await row(page, 'Groceries').click();
    await button(page, /^Edit target/).click();
    await page.waitForTimeout(500);
    return { x: 1030, y: 160, width: 400, height: 740 };
  },
  'add-payment': async page => {
    await button(page, 'Add a payment').click();
    await page.getByLabel('Amount').fill('14.50');
    await button(page, 'Sushi counter').click();
    return around(page, [
      page.getByRole('form', { name: 'Add a transaction' }),
    ]);
  },
  'add-account': async page => {
    await button(page, 'Add account').click();
    await page.getByRole('textbox', { name: 'Name' }).fill('My bank');
    await page.getByRole('textbox', { name: 'Balance' }).fill('1,800.00');
    return around(page, [dialog(page)], 0);
  },
  currency: async page => {
    await button(page, 'Add account').click();
    await page.getByRole('textbox', { name: 'Name' }).fill('Lagos account');
    await choose(page, page.getByLabel(/Currency/), 'NGN');
    await page.getByRole('textbox', { name: 'Balance' }).fill('250,000');
    return around(page, [dialog(page)], 0);
  },
  bills: async page => {
    await go(page, '/accounts');
    await button(page, /^Scheduled transactions/).click();
    return { x: 78, y: 180, width: 1350, height: 340 };
  },
  outlook: async page => {
    await go(page, '/reports?tab=outlook');
    return { x: 78, y: 155, width: 1350, height: 720 };
  },
  insights: async page => {
    await go(page, '/reports');
    return { x: 78, y: 60, width: 1350, height: 740 };
  },
  'net-worth': async page => {
    await go(page, '/reports?tab=net-worth');
    return { x: 78, y: 60, width: 1350, height: 670 };
  },
  'buffer-days': async page => {
    await go(page, '/reports?tab=age-of-money');
    return { x: 78, y: 60, width: 1350, height: 600 };
  },
  rule: async page => {
    await go(page, '/settings/rules');
    await button(page, /Add new rule/).click();
    await page.getByPlaceholder('Choose a payee').click();
    await page.keyboard.type('City cinema', { delay: 40 });
    await page.waitForTimeout(600);
    await page.keyboard.press('Enter');
    await page.getByPlaceholder('Choose a category').fill('Films');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    return around(page, [dialog(page)], 0);
  },
  investments: async page => {
    await openAccount(page, 'Investments');
    await button(page, /^Holdings/).click();
    await page.waitForTimeout(500);
    return around(page, [dialog(page)], 60);
  },
  reconcile: async page => {
    await openAccount(page, 'Current account');
    await button(page, 'Reconcile').click();
    return { x: 900, y: 120, width: 530, height: 260 };
  },
  search: async page => {
    await go(page, '/accounts');
    await page.getByPlaceholder('Search').fill('cinema');
    await page.waitForTimeout(800);
    return { x: 78, y: 10, width: 1350, height: 460 };
  },
  'pay-in-n': async page => {
    await openAccount(page, 'Current account');
    await pick(page, 'City cinema');
    await button(page, /Pay in N$/).click();
    const form = dialog(page);
    await form.getByLabel('Shop', { exact: true }).fill('Trainers shop');
    await form.getByLabel('Paid with', { exact: true }).fill('Klarna');
    await form.getByLabel('Full price').fill('120.00');
    await choose(page, form.locator('select').nth(0), '4');
    await choose(page, form.locator('select').last(), 'Clothes');
    return around(page, [form], 0);
  },
  refund: async page => {
    await openAccount(page, 'Current account');
    await pick(page, 'City cinema');
    await button(page, /^Refund/).click();
    return around(page, [dialog(page)], 110);
  },
  loan: async page => {
    await button(page, 'Add account').click();
    await page.getByRole('textbox', { name: 'Name' }).fill('Student loan');
    await choose(page, page.locator('select').first(), 'Student loan');
    await page.getByLabel(/Interest rate/).fill('3.5');
    await page
      .getByLabel(/Monthly payment/)
      .first()
      .fill('110');
    await page.getByLabel(/Owed/).fill('6000');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await page.waitForTimeout(1500);
    return { x: 78, y: 10, width: 1240, height: 470 };
  },
  import: async page => {
    await openAccount(page, 'Current account');
    const chooser = page.waitForEvent('filechooser');
    await button(page, /^Import$/).click();
    await (
      await chooser
    ).setFiles({
      name: 'my-bank.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        'Date;Description;Amount\n14/01/2027;CARD CORNER MARKET;-18,40\n13/01/2027;TRANSFER ADA;25,00\n13/01/2027;CARD CITY CINEMA;-11,50\n12/01/2027;GREEN GROCER;-9,75\n',
      ),
    });
    await page.waitForTimeout(1500);
    return around(page, [dialog(page)], 0);
  },
  forecast: async page => {
    await page.getByRole('switch', { name: 'Forecast' }).click({ force: true });
    await page.waitForTimeout(1200);
    await button(page, 'Next month').click();
    await page.waitForTimeout(1000);
    const expected = page.getByRole('textbox', { name: /Expected/ }).first();
    await expected.fill('1800');
    await expected.press('Enter');
    await page.waitForTimeout(900);
    await button(page, /^Fund targets/).click();
    await page.waitForTimeout(1500);
    await page.mouse.move(700, 60);
  },
  'forecast-close': async page => {
    await LAPTOP.forecast(page);
    return { x: 850, y: 0, width: 580, height: 372 };
  },
  hidden: async page => {
    await button(page, 'Enable privacy mode').click();
    return { x: 78, y: 10, width: 1350, height: 540 };
  },
};
const PHONE = {
  budget: async () => undefined,
  category: async page => {
    await button(page, 'Open Eating out').click();
  },
  target: async page => {
    await button(page, 'Open Lisbon').click();
    await page.waitForTimeout(500);
    await button(page, /^Target/).click();
  },
  assign: async page => {
    await button(page, /^Rainy days: .* available/).click();
  },
  move: async page => {
    await button(page, 'Open Eating out').click();
    await page.getByRole('button', { name: 'Move', exact: true }).click();
  },
  'add-payment': async page => {
    await button(page, 'Add a transaction').click();
    const sheet = page.getByRole('dialog', { name: 'Add a transaction' });
    await sheet.getByRole('button', { name: 'Sushi counter' }).click();
    for (const key of ['1', '4', 'Decimal point', '5', '0']) {
      await sheet.getByRole('button', { name: key, exact: true }).click();
    }
  },
  accounts: async page => {
    await page.getByRole('link', { name: 'Accounts' }).click();
  },
  account: async page => {
    await page.getByRole('link', { name: 'Accounts' }).click();
    await button(page, /^Current account/).click();
    await page.waitForTimeout(900);
  },
  more: async page => {
    await page.getByRole('link', { name: 'More' }).click();
  },
  bill: async page => {
    await go(page, '/schedules');
  },
};

const wanted = process.argv.slice(2);
const isWanted = name =>
  wanted.length === 0 || wanted.some(each => name.includes(each));

const browser = await chromium.launch({
  executablePath: CHROMIUM || undefined,
  // Dates the European way round
  env: { ...process.env, LANGUAGE: 'en_GB' },
});
const problems = [];
const jobs = [
  ...Object.entries(LAPTOP).map(([name, prepare]) => ({
    name,
    prepare,
    options: { viewport: { width: 1440, height: 900 } },
  })),
  ...Object.entries(PHONE).map(([name, prepare]) => ({
    name: `phone-${name}`,
    prepare,
    options: {
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    },
  })),
].filter(job => isWanted(job.name));

async function take({ name, prepare, options }) {
  const page = await openDemo(browser, options);
  try {
    const clip = await prepare(page);
    await page.waitForTimeout(700);
    await sharp(await page.screenshot({ clip: clip ?? undefined }))
      .webp({ quality: 84 })
      .toFile(join(folder, `${name}.webp`));
    console.log(name);
  } catch (error) {
    problems.push(`${name}: ${error.message.split('\n')[0]}`);
    await page.screenshot({ path: `/tmp/guide-picture-${name}.png` });
  }
  await page.context().close();
}

// A few at a time
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await take(job);
  }),
);
await browser.close();
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
}
