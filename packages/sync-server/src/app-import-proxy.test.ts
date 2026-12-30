import express from 'express';
import request from 'supertest';
import { fetch } from 'undici';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { handlers } from './app-import-proxy';

vi.mock('undici', async importOriginal => ({
  ...(await importOriginal<object>()),
  fetch: vi.fn(),
}));

const session = vi.hoisted(() => ({ isValid: true }));
vi.mock('./util/middlewares', () => ({
  requestLoggerMiddleware: (_req: unknown, _res: unknown, next: () => void) =>
    next(),
  validateSessionMiddleware: (
    _req: unknown,
    res: { status: (code: number) => { send: (body: object) => void } },
    next: () => void,
  ) => (session.isValid ? next() : res.status(401).send({ status: 'error' })),
}));

const app = express().use('/import-proxy', handlers);
const token = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0';
const planId = '8b8f26f3-236a-4ab9-8af0-4fe50c504955';

function answer(status: number, body: unknown) {
  return { status, json: async () => body } as never;
}

beforeEach(() => {
  session.isValid = true;
  vi.mocked(fetch).mockReset();
});

describe('import proxy', () => {
  it('passes the list of budgets on, with the token in the header', async () => {
    vi.mocked(fetch).mockResolvedValue(
      answer(200, { data: { plans: [{ id: planId, name: 'Mine' }] } }),
    );
    const res = await request(app).post('/import-proxy/plans').send({ token });
    expect(res.body.status).toBe('ok');
    expect(res.body.data.status).toBe(200);
    expect(res.body.data.body.data.plans).toHaveLength(1);
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).toBe('https://api.ynab.com/v1/plans');
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${token}`,
    );
  });

  it('passes a refused token on as a status, not an error', async () => {
    vi.mocked(fetch).mockResolvedValue(answer(401, { error: { id: '401' } }));
    const res = await request(app).post('/import-proxy/plans').send({ token });
    expect(res.body.data.status).toBe(401);
  });

  it('fetches one budget by id and nothing else', async () => {
    vi.mocked(fetch).mockResolvedValue(answer(200, { data: { plan: {} } }));
    await request(app).post('/import-proxy/plan').send({ token, planId });
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toBe(
      `https://api.ynab.com/v1/plans/${planId}`,
    );
  });

  it('refuses anything that is not a token or a budget id', async () => {
    const bad = await request(app)
      .post('/import-proxy/plan')
      .send({ token, planId: '../user' });
    expect(bad.status).toBe(400);
    const worse = await request(app)
      .post('/import-proxy/plans')
      .send({ token: 'x y' });
    expect(worse.status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('needs a signed-in session', async () => {
    session.isValid = false;
    const res = await request(app).post('/import-proxy/plans').send({ token });
    expect(res.status).toBe(401);
  });

  it('says so when the old app cannot be reached', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('down'));
    const res = await request(app).post('/import-proxy/plans').send({ token });
    expect(res.status).toBe(502);
  });
});
