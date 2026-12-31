import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';

import { getAccountDb } from './account-db';
import { handlers as app } from './app-devices';

const PHONE = 'Mozilla/5.0 (iPhone; made up)';

let me: string;
let other: string;

function signIn(userId: string, expiresAt = -1) {
  const token = `token-${uuidv4()}`;
  getAccountDb().mutate(
    'INSERT INTO sessions (token, user_id, expires_at, auth_method) VALUES (?, ?, ?, ?)',
    [token, userId, expiresAt, 'password'],
  );
  return token;
}

function list(token: string, userAgent = 'laptop') {
  return request(app)
    .get('/')
    .set('x-actual-token', token)
    .set('user-agent', userAgent);
}

beforeEach(() => {
  [me, other] = [uuidv4(), uuidv4()];
  for (const id of [me, other]) {
    getAccountDb().mutate(
      'INSERT INTO users (id, user_name, display_name, enabled, owner, role) VALUES (?, ?, ?, 1, 0, ?)',
      [id, id, id, 'BASIC'],
    );
  }
});

afterEach(() => {
  for (const id of [me, other]) {
    getAccountDb().mutate('DELETE FROM sessions WHERE user_id = ?', [id]);
    getAccountDb().mutate('DELETE FROM users WHERE id = ?', [id]);
  }
});

describe('signed-in devices', () => {
  it('shows only my own, this one first, without giving the tokens away', async () => {
    const [laptop, phone] = [signIn(me), signIn(me)];
    signIn(other);
    signIn(me, Math.floor(Date.now() / 1000) - 10); // ran out
    await list(phone, PHONE).expect(200);
    const { body, text } = await list(laptop).expect(200);

    expect(body.data).toMatchObject([
      { userAgent: 'laptop', isCurrent: true },
      { userAgent: PHONE, isCurrent: false },
    ]);
    expect(body.data[1].lastSeenAt).toBeGreaterThan(Date.now() / 1000 - 60);
    expect(text).not.toContain(laptop);
    expect(text).not.toContain(phone);
  });

  it('signs one device out, and nobody else', async () => {
    const [laptop, phone, tablet] = [signIn(me), signIn(me), signIn(me)];
    const stranger = signIn(other);
    await list(phone, PHONE);
    const { body } = await list(laptop);
    const { id } = body.data.find(
      (device: { userAgent: string }) => device.userAgent === PHONE,
    );

    // Not by another person
    await request(app)
      .post('/sign-out')
      .set('x-actual-token', stranger)
      .send({ id })
      .expect(200);
    await list(phone, PHONE).expect(200);

    await request(app)
      .post('/sign-out')
      .set('x-actual-token', laptop)
      .send({ id })
      .expect(200);
    await list(phone).expect(401);
    await list(tablet).expect(200);
    await list(stranger).expect(200);
    expect(
      getAccountDb().first('SELECT * FROM guapwise_devices WHERE token = ?', [
        phone,
      ]),
    ).toBeNull();
  });

  it('signs every other device out and keeps this one', async () => {
    const [laptop, phone, stranger] = [signIn(me), signIn(me), signIn(other)];
    signIn(me);
    const { body } = await request(app)
      .post('/sign-out-others')
      .set('x-actual-token', laptop)
      .expect(200);
    expect(body.data).toEqual({ signedOut: 2 });
    await list(phone).expect(401);
    await list(stranger).expect(200);
    expect((await list(laptop)).body.data).toHaveLength(1);
  });

  it('is not open to AI or API keys, or without a sign-in', async () => {
    for (const token of ['', 'actual_' + 'a'.repeat(43), 'aiw_made-up']) {
      expect((await list(token)).status).toBe(401);
      const { status } = await request(app)
        .post('/sign-out-others')
        .set('x-actual-token', token);
      expect(status).toBe(401);
    }
  });

  it('asks which device', async () => {
    const { status } = await request(app)
      .post('/sign-out')
      .set('x-actual-token', signIn(me))
      .send({});
    expect(status).toBe(400);
  });
});
