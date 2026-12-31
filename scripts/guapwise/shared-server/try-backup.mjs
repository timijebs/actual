#!/usr/bin/env node
// Tries backup.sh and restore.sh on this computer, with a real GuapWise server
// and a stand-in for the "docker compose" commands they use.
//   yarn workspace @actual-app/sync-server build
//   node scripts/guapwise/shared-server/try-backup.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const syncServer = join(here, '../../../packages/sync-server');
const PORT = 5126;
const MAIL_PORT = 5127;
const CONTROL_PORT = 5128;
const URL_ = `http://127.0.0.1:${PORT}`;
const dir = mkdtempSync(join(tmpdir(), 'guapwise-backup-'));
mkdirSync(join(dir, 'data'));
mkdirSync(join(dir, 'bin'));

const codes = new Map();
const mail = createServer((req, res) => {
  let body = '';
  req.on('data', chunk => (body += chunk));
  req.on('end', () => {
    const { to, text } = JSON.parse(body);
    codes.set([to].flat()[0], text.match(/\d{4}\s?\d{4}/)[0]);
    res.end('{}');
  });
}).listen(MAIL_PORT);

let app = null;
async function start() {
  app = spawn(process.execPath, ['build/app.js'], {
    cwd: syncServer,
    stdio: 'ignore',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      ACTUAL_PORT: String(PORT),
      ACTUAL_HOSTNAME: '127.0.0.1',
      ACTUAL_DATA_DIR: join(dir, 'data'),
      GUAPWISE_SHARED: 'true',
      GUAPWISE_MAIL_KEY: 'stand-in',
      GUAPWISE_MAIL_URL: `http://127.0.0.1:${MAIL_PORT}/`,
    },
  });
}
async function stop() {
  if (!app || app.exitCode != null) return;
  const ended = new Promise(resolve => app.once('exit', resolve));
  app.kill();
  await ended;
}
async function isUp() {
  return fetch(`${URL_}/health`).then(
    response => response.ok,
    () => false,
  );
}
async function untilUp() {
  for (let tries = 0; tries < 60; tries++) {
    if (await isUp()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('The server did not start');
}

// "docker compose stop|start|exec" asks this script to do it
const control = createServer(async (req, res) => {
  if (req.url === '/stop') await stop();
  if (req.url === '/start') await start();
  res.statusCode = req.url === '/exec' && !(await isUp()) ? 500 : 200;
  res.end();
}).listen(CONTROL_PORT);
writeFileSync(
  join(dir, 'bin/docker'),
  `#!/bin/sh\nexec curl -fsS -m 20 "http://127.0.0.1:${CONTROL_PORT}/$2"\n`,
  { mode: 0o755 },
);

const env = {
  ...process.env,
  PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
  GUAPWISE_DIR: dir,
  GUAPWISE_LOCK: join(dir, 'lock'),
  GUAPWISE_TRIES: '4',
};
// Not execFileSync: this process has to answer the stand-in meanwhile
const run = (script, ...args) =>
  new Promise(resolve => {
    const child = spawn('bash', [join(here, script), ...args], { env });
    let output = '';
    child.stdout.on('data', chunk => (output += chunk));
    child.stderr.on('data', chunk => (output += chunk));
    child.on('exit', code => resolve({ code, output }));
  });

async function post(path, body) {
  const response = await fetch(URL_ + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return response.json();
}
async function signIn(email) {
  const { data } = await post('/account/email-code', { email });
  const code = codes.get(email).replace(/\D/g, '');
  return (await post('/account/login', { ...data, code })).data.token;
}
async function upload(token, fileId, content, groupId) {
  const response = await fetch(`${URL_}/sync/upload-user-file`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/encrypted-file',
      'X-ACTUAL-TOKEN': token,
      'X-ACTUAL-FILE-ID': fileId,
      'X-ACTUAL-NAME': 'Home',
      'X-ACTUAL-FORMAT': '2',
      ...(groupId ? { 'X-ACTUAL-GROUP-ID': groupId } : {}),
    },
    body: content,
  });
  assert.equal(response.status, 200);
  return (await response.json()).groupId;
}
const read = (token, fileId) =>
  fetch(`${URL_}/sync/download-user-file`, {
    headers: { 'X-ACTUAL-TOKEN': token, 'X-ACTUAL-FILE-ID': fileId },
  });
const step = text => console.log(`✓ ${text}`);

try {
  await start();
  await untilUp();
  const ada = await signIn('ada@example.test');
  const ben = await signIn('ben@example.test');
  const group = await upload(ada, 'budget-of-ada', 'as it was at night');
  await upload(ben, 'budget-of-ben', 'the one of Ben');

  mkdirSync(join(dir, 'backups'));
  for (const day of ['2020-01-01', '2020-06-30']) {
    writeFileSync(
      join(dir, `backups/guapwise-shared-${day}_030000.tar.gz`),
      '',
    );
  }
  const backup = await run('backup.sh');
  assert.equal(backup.code, 0, backup.output);
  await untilUp();
  const copies = readdirSync(join(dir, 'backups'));
  assert.equal(copies.length, 1, copies.join());
  step('a copy is made, the server is back, copies past 14 days are gone');

  await upload(ada, 'budget-of-ada', 'broken by accident', group);
  await fetch(`${URL_}/account/delete-account`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-ACTUAL-TOKEN': ben },
    body: JSON.stringify({ email: 'ben@example.test' }),
  });

  const restore = await run('restore.sh', copies[0]);
  assert.equal(restore.code, 0, restore.output);
  await untilUp();
  const budget = await read(ada, 'budget-of-ada');
  assert.equal(await budget.text(), 'as it was at night');
  step('the copy is put back: same budget, and the sign-in still works');

  assert.notEqual((await read(ben, 'budget-of-ben')).status, 200);
  assert.ok(
    !readdirSync(join(dir, 'data/user-files')).some(name =>
      name.includes('budget-of-ben'),
    ),
  );
  step('an account deleted after the copy was made stays deleted');

  // A copy whose database is damaged: the server must not be left down
  const bad = join(dir, 'bad');
  mkdirSync(join(bad, 'data/server-files'), { recursive: true });
  writeFileSync(
    join(bad, 'data/server-files/account.sqlite'),
    'not a database',
  );
  execFileSync('tar', ['-czf', join(dir, 'backups/bad.tar.gz'), 'data'], {
    cwd: bad,
  });
  const refused = await run('restore.sh', 'bad.tar.gz');
  assert.equal(refused.code, 1, refused.output);
  await untilUp();
  assert.equal(
    await (await read(ada, 'budget-of-ada')).text(),
    'as it was at night',
  );
  step('a damaged copy is taken off again and the server runs as before');
  console.log('All good.');
} finally {
  await stop();
  mail.close();
  control.close();
  control.closeAllConnections();
  rmSync(dir, { recursive: true, force: true });
}
