import * as asyncStorage from '#platform/server/asyncStorage';
import * as connection from '#platform/server/connection';
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import * as forecast from '#server/forecast/guapwise-forecast';
import * as post from '#server/post';
import * as prefs from '#server/prefs';
import { setServer } from '#server/server-config';
import { bankLinkPrefKey, serializeBankLink } from '#shared/guapwise-bank-link';

import { app } from './app';

const VALID_UNTIL = '2027-03-29T00:00:00.000Z';

const sent: Array<{ url: string; body: unknown }> = [];
const events: unknown[] = [];

beforeEach(async () => {
  await global.emptyDatabase()();
  await loadMappings();
  sent.length = 0;
  events.length = 0;
  setServer('https://budget.example');
  vi.mocked(asyncStorage.getItem).mockResolvedValue('token');
  vi.spyOn(prefs, 'getPrefs').mockReturnValue({
    id: 'on-device',
    cloudFileId: 'cloud',
  });
  vi.spyOn(connection, 'send').mockImplementation((name: string, data) => {
    if (name === 'guapwise-bank-access') events.push(data);
  });
  vi.spyOn(post, 'post').mockImplementation(async (url, body) => {
    sent.push({ url: String(url), body });
    return { result: 'ended' };
  });

  const bank = await db.insertWithUUID('banks', { bank_id: 'b', name: 'LCL' });
  for (const id of ['one', 'two']) {
    await db.insertAccount({
      id,
      name: id,
      bank,
      account_id: `uid-${id}`,
      account_sync_source: 'enableBanking',
    });
    await db.update('preferences', {
      id: bankLinkPrefKey(id),
      value: serializeBankLink({
        validUntil: VALID_UNTIL,
        institution: 'LCL',
        country: 'FR',
        iban: null,
        hash: null,
        linkedAt: VALID_UNTIL,
      }),
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  setServer(null as unknown as string);
});

const unlink = (id: string) => app.handlers['account-unlink']({ id });

describe('unlinking a bank', () => {
  it('tells the server what this budget still uses, and says what happened', async () => {
    await unlink('one');
    await vi.waitFor(() => expect(events).toHaveLength(1));
    expect(sent).toEqual([
      {
        url: 'https://budget.example/enablebanking/release-account',
        body: {
          accountId: 'uid-one',
          stillLinked: ['uid-two'],
          isReplaced: false,
          budgetId: 'cloud',
          localBudgetId: 'on-device',
        },
      },
    ]);
    expect(events).toEqual([
      { result: 'ended', bank: 'LCL', validUntil: VALID_UNTIL },
    ]);
  });

  it('unlinks here even when the server does not answer', async () => {
    vi.mocked(post.post).mockRejectedValue(new Error('network-failure'));
    await unlink('one');
    await vi.waitFor(() => expect(events).toHaveLength(1));
    expect(events[0]).toMatchObject({ result: 'failed' });
    const account = await db.first<db.DbAccount>(
      "SELECT * FROM accounts WHERE id = 'one'",
    );
    expect(account).toMatchObject({ account_id: null, bank: null });
  });

  it('leaves the bank alone in a forecast', async () => {
    vi.spyOn(forecast, 'isForecastActive').mockReturnValue(true);
    await unlink('one');
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(sent).toEqual([]);
    expect(events).toEqual([]);
  });
});
