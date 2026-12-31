#!/usr/bin/env node
// Tries the shared server the way people use it: a real server on this
// computer, a stand-in for the mail service, and four devices (a laptop and a
// phone for each of two people). About a minute.
//
//   1. yarn build:browser --skip-translations
//   2. yarn workspace @actual-app/sync-server build
//   3. node scripts/guapwise/try-shared-server.mjs [folder for pictures]
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { createServer, request } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// oxlint-disable-next-line actual/no-extraneous-dependencies
import { chromium } from '@playwright/test';

const repo = join(dirname(fileURLToPath(import.meta.url)), '../..');
const pictures = process.argv[2];
if (pictures) mkdirSync(pictures, { recursive: true });
const PORT = 5116;
const MAIL_PORT = 5117;
const APP = `http://localhost:${PORT}`;
const dataDir = mkdtempSync(join(tmpdir(), 'guapwise-shared-'));

// --- The stand-in mail service: it keeps the last code sent to each address
const codes = new Map();
const mail = createServer((req, res) => {
  let body = '';
  req.on('data', chunk => (body += chunk));
  req.on('end', () => {
    const { to, text } = JSON.parse(body);
    codes.set([to].flat()[0], text.match(/\d{4}\s?\d{4}/)?.[0]);
    res.setHeader('content-type', 'application/json');
    res.end('{"id":"1"}');
  });
}).listen(MAIL_PORT);

const server = spawn(process.execPath, ['build/app.js'], {
  cwd: join(repo, 'packages/sync-server'),
  env: {
    ...process.env,
    NODE_ENV: 'production',
    ACTUAL_PORT: String(PORT),
    ACTUAL_HOSTNAME: '127.0.0.1',
    ACTUAL_DATA_DIR: dataDir,
    GUAPWISE_SHARED: 'true',
    GUAPWISE_SHARED_INVITE: 'friends',
    GUAPWISE_MAIL_KEY: 'stand-in',
    GUAPWISE_MAIL_URL: `http://127.0.0.1:${MAIL_PORT}/`,
  },
});
let log = '';
server.stdout.on('data', chunk => (log += chunk));
server.stderr.on('data', chunk => (log += chunk));

// --- The two real addresses, as this browser sees them. The old one is only
// files, so it answers anything it does not know with the app's page.
const OLD_HOME = 'https://guapwise.vercel.app';
const NEW_HOME = 'https://app.guapwise.eu';
const SECURE_PORT = 5118;
const [key, cert] = ['key.pem', 'cert.pem'].map(name => join(dataDir, name));
execFileSync(
  'openssl',
  `req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=stand-in -keyout ${key} -out ${cert}`.split(
    ' ',
  ),
  { stdio: 'ignore' },
);
let isAway = false;
let isOnlyFiles = false;
const addresses = createSecureServer(
  { key: readFileSync(key), cert: readFileSync(cert) },
  (req, res) => {
    const isOld = `https://${req.headers.host}` === OLD_HOME;
    if (isAway && !isOld) {
      req.socket.destroy();
      return;
    }
    const isServerPath = /^\/(account|sync|devices|info|mode)\b/.test(req.url);
    if (isOnlyFiles && !isOld && isServerPath) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end('{"status":"error","reason":"not-found"}');
      return;
    }
    const path = isOld && isServerPath ? '/' : req.url;
    const onward = request(
      { port: PORT, path, method: req.method, headers: req.headers },
      answer => {
        res.writeHead(answer.statusCode, answer.headers);
        answer.pipe(res);
      },
    );
    onward.on('error', () => res.destroy());
    req.pipe(onward);
  },
).listen(SECURE_PORT);

const browser = await chromium.launch({
  executablePath: process.env.GW_CHROMIUM ?? '/opt/pw-browsers/chromium',
  args: [
    '--no-proxy-server',
    '--ignore-certificate-errors',
    `--host-resolver-rules=${[OLD_HOME, NEW_HOME]
      .map(home => `MAP ${new URL(home).host}:443 127.0.0.1:${SECURE_PORT}`)
      .join()}`,
  ],
});
const LAPTOP = { viewport: { width: 1400, height: 900 } };
const PHONE = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
};
const problems = [];

async function device(name, size, path = '/', home = APP) {
  const context = await browser.newContext({ ...size, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', error => problems.push(`${name}: ${error.message}`));
  await page.goto(home + path);
  return page;
}

async function picture(page, name) {
  if (!pictures) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(pictures, `${name}.png`) });
}

function step(text) {
  console.log(`✓ ${text}`);
}

/** Types the email and the code that was sent, as a person does. */
async function signIn(page, email, { invite, shot } = {}) {
  await page.getByLabel('Your email address').fill(email);
  if (shot) await picture(page, `${shot}-1-email`);
  codes.delete(email);
  await page.getByRole('button', { name: 'Send me a code' }).click();
  const field = page.getByLabel('Code from the email');
  await field.waitFor();
  if (shot) await picture(page, `${shot}-2-code`);
  await field.fill(codes.get(email));
  if (invite) {
    await page.getByLabel('Invitation code').fill(invite);
    await page
      .getByRole('button', { name: 'Sign in', exact: true })
      .last()
      .click();
  }
}

const groupNames = page =>
  page.evaluate(async () =>
    (await window.$send('get-categories')).grouped.map(group => group.name),
  );
const addGroup = (page, name) =>
  page.evaluate(
    async groupName =>
      window.$send('category-group-create', { name: groupName }),
    name,
  );
const syncNow = page => page.evaluate(() => window.$send('sync'));
const budgetFolders = page =>
  page.evaluate(async () => window.$send('get-budgets'));

async function untilHasGroup(page, name) {
  for (let tries = 0; tries < 30; tries++) {
    if ((await groupNames(page)).includes(name)) return;
    await syncNow(page);
    await page.waitForTimeout(300);
  }
  throw new Error(`"${name}" never arrived`);
}

async function openSettings(page) {
  await page.evaluate(() => window.__navigate('/settings/general'));
  await page.getByText('Laptop and phone', { exact: true }).first().waitFor();
}

try {
  for (let tries = 0; ; tries++) {
    try {
      if ((await fetch(`${APP}/health`)).ok) break;
    } catch {
      if (tries > 50) throw new Error('The server did not start');
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  }

  // --- Ada starts without an account, and signs in later
  const adaLaptop = await device('Ada laptop', LAPTOP);
  await adaLaptop.getByRole('button', { name: 'Start a new budget' }).waitFor();
  await picture(adaLaptop, 'welcome');
  await adaLaptop.getByRole('button', { name: 'Start a new budget' }).click();
  await adaLaptop.waitForURL('**/budget');
  await addGroup(adaLaptop, 'Made before signing in');
  assert.equal(readdirSync(join(dataDir, 'user-files')).length, 0);
  step('a new visitor starts a budget without an account; nothing is sent');

  await openSettings(adaLaptop);
  await picture(adaLaptop, 'settings-before');
  await adaLaptop
    .getByTestId('settings')
    .getByRole('button', { name: 'Sign in' })
    .click();
  await signIn(adaLaptop, 'ada@example.test', {
    invite: 'friends',
    shot: 'sign-in',
  });
  await adaLaptop.getByText(/On your other device, open/).waitFor();
  await picture(adaLaptop, 'sign-in-3-done');
  await adaLaptop.getByRole('button', { name: 'Got it' }).click();
  await adaLaptop.getByText('ada@example.test').first().waitFor();
  await picture(adaLaptop, 'settings-after');
  step('she signs in with an invitation and her budget goes along');

  const adaPhone = await device('Ada phone', PHONE);
  await adaPhone
    .getByRole('button', { name: 'I already use GuapWise' })
    .click();
  await signIn(adaPhone, 'ada@example.test', { shot: 'phone' });
  await adaPhone.waitForURL('**/budget');
  await untilHasGroup(adaPhone, 'Made before signing in');
  await picture(adaPhone, 'phone-budget');
  step('her phone opens the same budget; no invitation asked again');

  await addGroup(adaPhone, 'Made on the phone');
  await untilHasGroup(adaLaptop, 'Made on the phone');
  await addGroup(adaLaptop, 'Made on the laptop');
  await untilHasGroup(adaPhone, 'Made on the laptop');
  step('changes go both ways');

  await adaPhone.context().setOffline(true);
  await addGroup(adaPhone, 'Made in a tunnel');
  await syncNow(adaPhone);
  await adaPhone.context().setOffline(false);
  await untilHasGroup(adaLaptop, 'Made in a tunnel');
  step('what was typed offline arrives later');

  // --- Ben, with a link that carries the invitation
  const benLaptop = await device('Ben laptop', LAPTOP, '/?invite=friends');
  await benLaptop.getByRole('button', { name: 'Start a new budget' }).click();
  await benLaptop.waitForURL('**/budget');
  await addGroup(benLaptop, 'Of Ben');
  await openSettings(benLaptop);
  await benLaptop
    .getByTestId('settings')
    .getByRole('button', { name: 'Sign in' })
    .click();
  await signIn(benLaptop, 'ben@example.test');
  await benLaptop.getByRole('button', { name: 'Got it' }).click();
  step('Ben joins with an invitation link and types no code');

  const adaFiles = await adaLaptop.evaluate(() =>
    window.$send('get-remote-files'),
  );
  const benFiles = await benLaptop.evaluate(() =>
    window.$send('get-remote-files'),
  );
  assert.equal(adaFiles.length, 1);
  assert.equal(benFiles.length, 1);
  assert.notEqual(adaFiles[0].fileId, benFiles[0].fileId);
  const stolen = await benLaptop.evaluate(
    cloudFileId => window.$send('download-budget', { cloudFileId }),
    adaFiles[0].fileId,
  );
  assert.ok(stolen.error, 'Ben could open the budget of Ada');
  step('Ben sees his own budget only, and cannot open the one of Ada');

  // --- Ben already has a budget on his phone, too
  const benPhone = await device('Ben phone', PHONE);
  await benPhone.getByRole('button', { name: 'Start a new budget' }).click();
  await benPhone.waitForURL('**/budget');
  await addGroup(benPhone, 'Only on the phone of Ben');
  await benPhone.evaluate(() => window.__navigate('/more'));
  await benPhone.getByRole('button', { name: /^Laptop and phone/ }).click();
  await signIn(benPhone, 'ben@example.test');
  await benPhone.getByText('You already have a budget').waitFor();
  await picture(benPhone, 'phone-choose');
  await benPhone
    .getByRole('button', { name: /^Add .* from this device/ })
    .click();
  await benPhone.getByRole('button', { name: 'Got it' }).click();
  assert.equal(
    (await benPhone.evaluate(() => window.$send('get-remote-files'))).length,
    2,
  );
  step('a budget made on the second device can be added beside the first');

  // --- Leaving
  await openSettings(adaPhone);
  await picture(adaPhone, 'phone-settings');
  await adaPhone
    .getByTestId('settings')
    .getByRole('button', { name: 'Sign out', exact: true })
    .first()
    .click();
  await picture(adaPhone, 'phone-sign-out');
  await adaPhone.getByRole('button', { name: /^Keep my budgets here/ }).click();
  await adaPhone
    .getByText('The same budget on every device', { exact: true })
    .waitFor();
  await addGroup(adaPhone, 'After leaving');
  await syncNow(adaLaptop);
  assert.ok((await groupNames(adaPhone)).includes('Made on the laptop'));
  assert.ok(!(await groupNames(adaLaptop)).includes('After leaving'));
  assert.ok((await budgetFolders(adaPhone)).every(file => !file.cloudFileId));
  await adaPhone.reload();
  await adaPhone.getByRole('link', { name: 'Budget' }).first().waitFor();
  assert.ok((await groupNames(adaPhone)).includes('After leaving'));
  step('signing out keeps the budget on that device, on its own');

  await openSettings(benPhone);
  await benPhone
    .getByTestId('settings')
    .getByRole('button', { name: 'Sign out', exact: true })
    .first()
    .click();
  await benPhone.getByRole('button', { name: /^Remove them/ }).click();
  await benPhone.getByRole('button', { name: 'Start a new budget' }).waitFor();
  assert.equal((await budgetFolders(benPhone)).length, 0);
  step('or takes it off a borrowed one');

  await openSettings(adaLaptop);
  await adaLaptop.getByRole('button', { name: 'Delete', exact: true }).click();
  await adaLaptop.getByRole('textbox').last().fill('ada@example.test');
  await picture(adaLaptop, 'delete-account');
  await adaLaptop.getByRole('button', { name: 'Delete my account' }).click();
  await adaLaptop
    .getByText('Your account is deleted.', { exact: false })
    .waitFor();
  assert.ok((await groupNames(adaLaptop)).includes('Made in a tunnel'));
  const left = readdirSync(join(dataDir, 'user-files')).join(' ');
  assert.ok(!left.includes(adaFiles[0].fileId));
  assert.ok(!left.includes(adaFiles[0].groupId));
  assert.ok(left.includes(benFiles[0].fileId));
  step('deleting the account empties the server, not the laptop');

  // --- Before the server takes over, the new address holds only the app
  isOnlyFiles = true;
  const early = await device('Early visitor', LAPTOP, '/?demo', NEW_HOME);
  await early.waitForURL('**/budget');
  await early.goto(NEW_HOME);
  await early.waitForURL('**/budget');
  await early.evaluate(() => window.__navigate('/settings/general'));
  await early.getByText('Formatting', { exact: true }).waitFor();
  await early.waitForTimeout(500);
  assert.equal(
    await early.getByText('Laptop and phone', { exact: true }).count(),
    0,
  );
  const earlyOld = await device(
    'Early, old address',
    LAPTOP,
    '/?demo',
    OLD_HOME,
  );
  await earlyOld.waitForURL('**/budget');
  assert.equal(new URL(earlyOld.url()).origin, OLD_HOME);
  isOnlyFiles = false;
  await early.reload();
  await early.getByText('The same budget on every device').waitFor();
  step('nothing about signing in shows until the server is there');

  // --- Cleo budgets at the old address since before there was a server
  const cleo = await device('Cleo', LAPTOP, '/?invite=friends', OLD_HOME);
  await cleo.waitForURL(`${NEW_HOME}/**`);
  await cleo.getByRole('button', { name: 'Start a new budget' }).waitFor();
  assert.equal(
    await cleo.evaluate(() => localStorage.getItem('guapwise-invite')),
    'friends',
  );
  step('someone new at the old address lands at the new one');
  const cleoOld = await cleo.context().newPage();
  cleoOld.setDefaultTimeout(20_000);
  // The server is away for a moment, as it was when Cleo began
  isAway = true;
  await cleoOld.goto(OLD_HOME);
  await cleoOld.getByRole('button', { name: 'Start a new budget' }).click();
  await cleoOld.waitForURL('**/budget');
  await addGroup(cleoOld, 'From the old address');
  isAway = false;
  await cleoOld.reload();
  await cleoOld.getByRole('button', { name: 'Take it along' }).waitFor();
  await picture(cleoOld, 'old-address');
  await cleoOld.getByRole('button', { name: 'Take it along' }).click();
  await signIn(cleoOld, 'cleo@example.test');
  await cleoOld.getByRole('button', { name: 'Got it' }).click();
  await cleoOld.getByRole('button', { name: 'Go there' }).click();
  await cleoOld.waitForURL(`${NEW_HOME}/**`);
  await cleoOld.getByRole('button', { name: 'I already use GuapWise' }).click();
  await signIn(cleoOld, 'cleo@example.test');
  await cleoOld.waitForURL('**/budget');
  await untilHasGroup(cleoOld, 'From the old address');
  step('a budget saved at the old address comes along to the new one');

  assert.deepEqual(problems, []);
  console.log('All good.');
} catch (error) {
  console.error(error);
  console.error('Page errors:', problems);
  console.error(log.split('\n').slice(-15).join('\n'));
  for (const [index, context] of browser.contexts().entries()) {
    await context
      .pages()[0]
      ?.screenshot({ path: join(tmpdir(), `shared-failure-${index}.png`) });
  }
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
  mail.close();
  addresses.close();
  rmSync(dataDir, { recursive: true, force: true });
}
