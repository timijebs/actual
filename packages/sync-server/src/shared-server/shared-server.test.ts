import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';

import { getAccountDb } from '#account-db';
import { handlers as syncApp } from '#app-sync';
import { config } from '#load-config';
import { getPathForGroupFile, getPathForUserFile } from '#util/paths';
import type { FileId, GroupId } from '#util/paths';

import {
  handlers as account,
  codeLimiter,
  signInLimiter,
} from './app-shared-account';
import { tidyUp } from './user-data';

type Mail = { to: string[]; subject: string; text: string };

let mails: Mail[] = [];
let mailStatus = 200;
let mailServer: http.Server;

function setConfig(key: string, value: unknown) {
  config.set(key, value);
}

beforeAll(async () => {
  mailServer = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => (body += chunk));
    req.on('end', () => {
      if (mailStatus === 200) mails.push(JSON.parse(body));
      res.writeHead(mailStatus).end('{}');
    });
  });
  await new Promise<void>(done => mailServer.listen(0, '127.0.0.1', done));
  const { port } = mailServer.address() as AddressInfo;
  setConfig('shared.mailUrl', `http://127.0.0.1:${port}/emails`);
});

afterAll(() => mailServer.close());

beforeEach(() => {
  mails = [];
  mailStatus = 200;
  setConfig('shared.enabled', true);
  setConfig('shared.places', 1000);
  setConfig('shared.invite', '');
  setConfig('shared.storageMB', 200);
  getAccountDb().mutate('DELETE FROM guapwise_sign_in_codes');
  for (const ip of ['::ffff:127.0.0.1', '127.0.0.1']) {
    codeLimiter.resetKey(ip);
    signInLimiter.resetKey(ip);
  }
});

const made: string[] = [];
afterEach(() => {
  setConfig('shared.enabled', false);
  for (const email of made.splice(0)) {
    getAccountDb().mutate(
      `DELETE FROM sessions WHERE user_id IN
         (SELECT id FROM users WHERE user_name = ?)`,
      [email],
    );
    getAccountDb().mutate('DELETE FROM users WHERE user_name = ?', [email]);
  }
});

function newEmail() {
  const email = `${uuidv4()}@example.com`;
  made.push(email);
  return email;
}

async function askCode(email: string) {
  const { body } = await request(account).post('/email-code').send({ email });
  return {
    ticket: body.data?.ticket as string,
    reason: body.reason as string | undefined,
    code: mails.at(-1)?.text.match(/\d{4} \d{4}/)?.[0] ?? '',
  };
}

function login(body: object) {
  return request(account).post('/login').send(body);
}

async function signUp(email = newEmail()) {
  const { ticket, code } = await askCode(email);
  const { body } = await login({ ticket, code });
  return { email, token: body.data.token as string, body };
}

function upload(token: string, fileId: string, content = 'budget') {
  return request(syncApp)
    .post('/upload-user-file')
    .set('x-actual-token', token)
    .set('x-actual-file-id', fileId)
    .set('x-actual-name', 'My%20budget')
    .set('x-actual-format', '2')
    .set('Content-Type', 'application/encrypted-file')
    .send(Buffer.from(content));
}

describe('signing in with an email address', () => {
  it('makes an account, and gets back into the same one', async () => {
    const first = await signUp();
    expect(first.body.data.isNew).toBe(true);
    expect(mails[0].to).toEqual([first.email]);

    // Written another way, it is still the same address
    const { ticket, code } = await askCode(` ${first.email.toUpperCase()} `);
    const { body } = await login({ ticket, code: code.replace(' ', '') });
    expect(body.data.isNew).toBe(false);

    const who = async (token: string) =>
      (await request(account).get('/validate').set('x-actual-token', token))
        .body.data;
    expect(await who(body.data.token)).toMatchObject({
      userName: first.email,
      loginMethod: 'email',
      permission: 'BASIC',
    });
    expect((await who(body.data.token)).userId).toBe(
      (await who(first.token)).userId,
    );
  });

  it('refuses a wrong code, and the right one after five wrong ones', async () => {
    const { ticket, code } = await askCode(newEmail());
    const wrong = code === '0000 0000' ? '1111 1111' : '0000 0000';
    for (let i = 0; i < 5; i++) {
      expect((await login({ ticket, code: wrong })).body.reason).toBe(
        'wrong-code',
      );
    }
    expect((await login({ ticket, code })).body.reason).toBe('code-expired');
  });

  it('accepts a code once, in time, and only with its own ticket', async () => {
    const mine = await askCode(newEmail());
    const theirs = await askCode(newEmail());
    expect(
      (await login({ ticket: mine.ticket, code: theirs.code })).status,
    ).toBe(400);
    expect((await login(mine)).status).toBe(200);
    expect((await login(mine)).body.reason).toBe('code-expired');

    getAccountDb().mutate(
      'UPDATE guapwise_sign_in_codes SET created_at = created_at - 1000',
    );
    expect((await login(theirs)).body.reason).toBe('code-expired');
    for (const body of [{}, { ticket: 1, code: [] }, { ticket: 'x' }]) {
      expect((await login(body)).status).toBe(400);
    }
  });

  it('stops sending codes to one address after a while', async () => {
    const email = newEmail();
    for (let i = 0; i < 4; i++) await askCode(email);
    expect((await askCode(email)).reason).toBe('too-many-codes');
    expect(mails).toHaveLength(4);
  });

  it('keeps emails for people with an account when strangers ask for many', async () => {
    const { email } = await signUp();
    const time = Math.floor(Date.now() / 1000);
    for (let i = 0; i < 40; i++) {
      getAccountDb().mutate(
        `INSERT INTO guapwise_sign_in_codes
           (ticket_hash, email, code_hash, created_at) VALUES (?, ?, '', ?)`,
        [uuidv4(), `${i}@example.com`, time],
      );
    }
    mails = [];
    // The same answer, so it does not tell who has an account
    expect((await askCode(newEmail())).ticket).toBeTruthy();
    expect(mails).toHaveLength(0);
    expect((await askCode(email)).ticket).toBeTruthy();
    expect(mails).toHaveLength(1);
  });

  it('says so when an address is no address, or the email did not go', async () => {
    for (const email of ['', 'me', 'a@b', 'a b@c.de', 'a@b.de, c@d.ef', 5]) {
      expect((await askCode(email as string)).reason).toBe('invalid-email');
    }
    mailStatus = 500;
    expect((await askCode(newEmail())).reason).toBe('mail-failed');
  });
});

describe('places', () => {
  it('asks a new person for the invitation, and nobody else', async () => {
    const old = await signUp();
    setConfig('shared.invite', 'Sunny Lemon');
    const again = await askCode(old.email);
    expect((await login(again)).status).toBe(200);

    const fresh = await askCode(newEmail());
    expect((await login(fresh)).body.reason).toBe('invite-needed');
    expect((await login({ ...fresh, invite: 'no' })).body.reason).toBe(
      'invite-needed',
    );
    expect((await login({ ...fresh, invite: ' sunny lemon ' })).status).toBe(
      200,
    );
  });

  it('makes no account when full, tells only the person who asked, and lets others in', async () => {
    const old = await signUp();
    setConfig('shared.places', 1);
    const { body } = await request(account).get('/needs-bootstrap');
    expect(body.data.shared).toEqual({ isOpen: false, needsInvite: false });

    const email = newEmail();
    const { ticket, reason } = await askCode(email);
    expect([Boolean(ticket), reason]).toEqual([true, undefined]);
    expect(mails.at(-1)?.subject).toContain('No place');
    expect((await login(await askCode(old.email))).status).toBe(200);
  });

  it('does not go over the limit when the last place goes meanwhile', async () => {
    const waiting = await askCode(newEmail());
    setConfig('shared.places', 0);
    expect((await login(waiting)).body.reason).toBe('no-places');
  });
});

describe('budgets of different people', () => {
  it("never lets one person list, read, change or delete another's", async () => {
    const [me, stranger] = [await signUp(), await signUp()];
    const fileId = uuidv4();
    const { body } = await upload(me.token, fileId).expect(200);

    const as = (token: string) => ({
      get: (path: string) =>
        request(syncApp)
          .get(path)
          .set('x-actual-token', token)
          .set('x-actual-file-id', fileId),
      post: (path: string, data: object) =>
        request(syncApp)
          .post(path)
          .set('x-actual-token', token)
          .send({ fileId, ...data }),
    });
    const them = as(stranger.token);
    expect((await them.get('/list-user-files')).body.data).toEqual([]);
    for (const response of [
      await them.get('/download-user-file'),
      await them.get('/get-user-file-info'),
      await them.post('/user-get-key', {}),
      await them.post('/user-create-key', { keyId: 'x' }),
      await them.post('/reset-user-file', {}),
      await them.post('/update-user-filename', { name: 'x' }),
      await them.post('/delete-user-file', {}),
      await upload(stranger.token, fileId, 'overwritten').set(
        'x-actual-group-id',
        body.groupId,
      ),
    ]) {
      expect(response.status).toBe(403);
    }
    const mine = as(me.token);
    expect((await mine.get('/list-user-files')).body.data).toMatchObject([
      { fileId, name: 'My budget' },
    ]);
    const { body: content } = await mine.get('/download-user-file');
    expect(String(content)).toBe('budget');
  });

  it('gives each account limited room', async () => {
    const { token } = await signUp();
    setConfig('shared.storageMB', 1);
    const [half, more] = ['a'.repeat(600_000), 'b'.repeat(600_000)];
    const fileId = uuidv4();
    const { body } = await upload(token, fileId, half).expect(200);
    expect((await upload(token, uuidv4(), more)).body.reason).toBe(
      'storage-full',
    );
    // The same budget again takes the place of what was there
    await upload(token, fileId, more)
      .set('x-actual-group-id', body.groupId)
      .expect(200);
  });
});

describe('deleting', () => {
  async function budgetOf(token: string) {
    const fileId = uuidv4();
    const { body } = await upload(token, fileId).expect(200);
    const paths = [
      getPathForUserFile(fileId as FileId),
      getPathForGroupFile(body.groupId as GroupId),
    ];
    fs.writeFileSync(paths[1], 'messages');
    return { fileId, exists: () => paths.map(path => fs.existsSync(path)) };
  }

  it('takes a budget off the disk, and it can be put back', async () => {
    const { token } = await signUp();
    const { fileId, exists } = await budgetOf(token);
    await request(syncApp)
      .post('/delete-user-file')
      .set('x-actual-token', token)
      .send({ fileId })
      .expect(200);
    expect(exists()).toEqual([false, false]);
    await upload(token, fileId).expect(200);
  });

  it('removes all of an account, and nothing of anyone else', async () => {
    const [me, other] = [await signUp(), await signUp()];
    const [mine, theirs] = [
      await budgetOf(me.token),
      await budgetOf(other.token),
    ];
    const remove = (email: string) =>
      request(account)
        .post('/delete-account')
        .set('x-actual-token', me.token)
        .send({ email });
    expect((await remove(other.email)).body.reason).toBe('invalid-email');
    expect(mine.exists()).toEqual([true, true]);

    await remove(me.email).expect(200);
    expect(mine.exists()).toEqual([false, false]);
    expect(theirs.exists()).toEqual([true, true]);
    await request(account)
      .get('/validate')
      .set('x-actual-token', me.token)
      .expect(401);
    await request(account)
      .get('/validate')
      .set('x-actual-token', other.token)
      .expect(200);
    const db = getAccountDb();
    for (const [sql, value] of [
      ['SELECT * FROM users WHERE user_name = ?', me.email],
      ['SELECT * FROM guapwise_sign_in_codes WHERE email = ?', me.email],
      ['SELECT * FROM files WHERE id = ?', mine.fileId],
    ]) {
      expect(db.all(sql, [value])).toEqual([]);
    }
  });

  it('keeps a deleted account deleted when an older copy is put back', async () => {
    const ada = await signUp();
    const ben = await signUp();
    const db = getAccountDb();
    const row = db.first('SELECT * FROM users WHERE user_name = ?', [
      ada.email,
    ]);
    await request(account)
      .post('/delete-account')
      .set('x-actual-token', ada.token)
      .send({ email: ada.email })
      .expect(200);
    const columns = Object.keys(row);
    db.mutate(
      `INSERT INTO users (${columns.join()}) VALUES (${columns.map(() => '?').join()})`,
      Object.values(row),
    );

    await tidyUp();

    const names = [ada, ben].map(({ email }) =>
      db.first('SELECT id FROM users WHERE user_name = ?', [email]),
    );
    expect(names).toEqual([null, { id: expect.any(String) }]);
  });

  it('forgets an address that only asked for a code', async () => {
    const [old, recent] = [newEmail(), newEmail()];
    await askCode(old);
    await askCode(recent);
    const db = getAccountDb();
    db.mutate(
      'UPDATE guapwise_sign_in_codes SET created_at = 1 WHERE email = ?',
      [old],
    );
    await tidyUp();
    expect(db.all('SELECT email FROM guapwise_sign_in_codes')).toEqual([
      { email: recent },
    ]);
  });
});
