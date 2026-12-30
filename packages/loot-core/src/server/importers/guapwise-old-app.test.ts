import * as asyncStorage from '#platform/server/asyncStorage';
import { fetch } from '#platform/server/fetch';
import { getServer, setServer } from '#server/server-config';

import { downloadPlan, listPlans } from './guapwise-old-app';
import type { TokenImportError } from './guapwise-old-app';

vi.mock('#platform/server/fetch', () => ({ fetch: vi.fn() }));
vi.mock('#platform/server/asyncStorage', () => ({ getItem: vi.fn() }));

const token = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0';
const planId = '8b8f26f3-236a-4ab9-8af0-4fe50c504955';
const plans = [
  { id: planId, name: 'Old', last_modified_on: '2025-01-01T00:00:00Z' },
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'New',
    last_modified_on: '2026-01-01T00:00:00Z',
  },
];

function reply(status: number, body: unknown) {
  return { status, json: async () => body } as Response;
}

async function problem(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as TokenImportError).problem;
  }
  return null;
}

beforeEach(() => {
  vi.mocked(fetch).mockReset();
  vi.mocked(asyncStorage.getItem).mockReset();
  setServer(null as never);
});

describe('importing with a token', () => {
  it('lists budgets, newest first', async () => {
    vi.mocked(fetch).mockResolvedValue(reply(200, { data: { plans } }));
    const list = await listPlans(token);
    expect(list.map(p => p.name)).toEqual(['New', 'Old']);
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).toBe('https://api.ynab.com/v1/plans');
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${token}`,
    );
  });

  it('falls back to the older address when the new one is unknown', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(reply(404, null))
      .mockResolvedValueOnce(reply(200, { data: { budgets: plans } }));
    expect(await listPlans(token)).toHaveLength(2);
    expect(String(vi.mocked(fetch).mock.calls[1][0])).toBe(
      'https://api.ynab.com/v1/budgets',
    );
  });

  it('tells a refused token from a busy service and an empty account', async () => {
    vi.mocked(fetch).mockResolvedValue(reply(401, null));
    expect(await problem(listPlans(token))).toBe('bad-token');
    vi.mocked(fetch).mockResolvedValue(reply(429, null));
    expect(await problem(listPlans(token))).toBe('rate-limit');
    vi.mocked(fetch).mockResolvedValue(reply(200, { data: { plans: [] } }));
    expect(await problem(listPlans(token))).toBe('no-plans');
  });

  it('says "blocked" when the browser cannot reach it and there is no server', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await problem(listPlans(token))).toBe('blocked');
  });

  it("asks the user's own server when the browser cannot reach it", async () => {
    vi.mocked(asyncStorage.getItem).mockResolvedValue('user-token');
    setServer('https://my.server');
    expect(getServer()?.IMPORT_SERVER).toContain('/import-proxy');
    vi.mocked(fetch)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        reply(200, {
          status: 'ok',
          data: { status: 200, body: { data: { plans } } },
        }),
      );
    expect(await listPlans(token)).toHaveLength(2);
    const [url, init] = vi.mocked(fetch).mock.calls[1];
    expect(String(url)).toBe('https://my.server/import-proxy/plans');
    expect((init?.headers as Record<string, string>)['X-ACTUAL-TOKEN']).toBe(
      'user-token',
    );
    // A `token` here would be read as the GuapWise session and refused.
    expect(JSON.parse(String(init?.body))).toEqual({ accessToken: token });
  });

  it('downloads one budget as bytes the importer can read', async () => {
    const body = {
      data: { plan: { accounts: [], transactions: [], months: [], name: 'X' } },
    };
    vi.mocked(fetch).mockResolvedValue(reply(200, body));
    const bytes = await downloadPlan(token, planId);
    expect(JSON.parse(new TextDecoder().decode(bytes))).toEqual(body);
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toBe(
      `https://api.ynab.com/v1/plans/${planId}`,
    );
  });

  it('refuses an answer that is not a whole budget', async () => {
    vi.mocked(fetch).mockResolvedValue(reply(200, { data: { plan: {} } }));
    expect(await problem(downloadPlan(token, planId))).toBe('unknown');
  });
});
