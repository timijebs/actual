import request from 'supertest';

import { getAccountDb } from '#account-db';
import { handlers } from '#app-enablebanking/app-enablebanking';
import {
  noteBankUse,
  rememberBankSession,
} from '#app-enablebanking/bank-access';
import { enableBankingService } from '#app-enablebanking/services/enablebanking-service';
import { EnableBankingError } from '#app-enablebanking/utils/errors';

const IN_A_MONTH = new Date(Date.now() + 30 * 86400_000).toISOString();

function approve(id: string, uids: string[], bank = 'LCL') {
  rememberBankSession({
    session_id: id,
    accounts: uids.map(uid => ({ uid })),
    aspsp: { name: bank, country: 'FR' },
    access: { valid_until: IN_A_MONTH },
  });
}

async function release(accountId: string, budgetId: string, body = {}) {
  const response = await request(handlers)
    .post('/release-account')
    .set('x-actual-token', 'valid-token')
    .send({ accountId, budgetId, stillLinked: [], ...body })
    .expect(200);
  return response.body.data.result;
}

const remove = vi.spyOn(enableBankingService, 'deleteSession');
const ended = () => remove.mock.calls.map(([id]) => id);

beforeEach(() => {
  remove.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  getAccountDb().exec(
    "DELETE FROM guapwise_bank_sessions; DELETE FROM guapwise_bank_uses; DELETE FROM files WHERE id = 'gone'",
  );
});

describe('ending the permission at the bank', () => {
  it('waits for the last account of the approval', async () => {
    approve('s1', ['a', 'b']);
    noteBankUse('a', { budgetId: 'home' });
    noteBankUse('b', { budgetId: 'home' });
    expect(await release('a', 'home', { stillLinked: ['b'] })).toBe('in-use');
    expect(ended()).toEqual([]);
    expect(await release('b', 'home')).toBe('ended');
    expect(ended()).toEqual(['s1']);
  });

  it('keeps it while another budget uses the same link', async () => {
    approve('s1', ['a']);
    noteBankUse('a', { budgetId: 'home' });
    noteBankUse('a', { budgetId: 'test' });
    expect(await release('a', 'test')).toBe('in-use');
    expect(await release('a', 'home')).toBe('ended');
  });

  it('does not count a budget that was deleted from the server', async () => {
    getAccountDb().mutate(
      "INSERT INTO files (id, name, deleted) VALUES ('gone', 'Old', 1)",
    );
    approve('s1', ['a']);
    noteBankUse('a', { budgetId: 'gone' });
    noteBankUse('a', { budgetId: 'home' });
    expect(await release('a', 'home')).toBe('ended');
  });

  it('knows a budget again after it went on the server', async () => {
    approve('s1', ['a']);
    noteBankUse('a', { budgetId: 'on-device' });
    noteBankUse('a', { budgetId: 'cloud', localBudgetId: 'on-device' });
    expect(await release('a', 'cloud')).toBe('ended');
  });

  it('also ends the approval a renewal left behind, never a fresh one', async () => {
    approve('old', ['a']);
    noteBankUse('a', { budgetId: 'home' });
    approve('new', ['a2']);
    noteBankUse('a2', { budgetId: 'home' });
    await release('a', 'home', { stillLinked: ['a2'], isReplaced: true });
    expect(ended()).toEqual([]);
    approve('just-approved', ['a3']);
    approve('other-bank', ['r'], 'Revolut');
    noteBankUse('r', { budgetId: 'home' });
    expect(await release('a2', 'home', { stillLinked: ['r'] })).toBe('ended');
    expect(ended()).toEqual(['new', 'old']);
  });

  it('says so when it does not know the link or the bank does not answer', async () => {
    expect(await release('from-before', 'home')).toBe('unknown');
    approve('s1', ['a']);
    noteBankUse('a', { budgetId: 'home' });
    remove.mockRejectedValueOnce(
      new EnableBankingError('x', 'INVALID_ACCESS_TOKEN', 'Wrong signature'),
    );
    expect(await release('a', 'home')).toBe('failed');
    remove.mockRejectedValueOnce(
      new EnableBankingError('x', 'INVALID_ACCESS_TOKEN', 'Session is closed'),
    );
    expect(await release('a', 'home')).toBe('ended');
  });

  it('refuses what makes no sense and who is not signed in', async () => {
    const post = async (body: object, token: string) => {
      const { status } = await request(handlers)
        .post('/release-account')
        .set('x-actual-token', token)
        .send(body);
      return status;
    };
    expect(await post({}, 'made-up')).toBe(401);
    for (const body of [
      {},
      { accountId: 'a', budgetId: 'b' },
      { accountId: 'a', budgetId: 'b', stillLinked: [1] },
    ]) {
      expect(await post(body, 'valid-token')).toBe(400);
    }
  });
});
