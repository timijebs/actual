import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { runMutator } from '#server/mutators';
import { clearUndo, undo, undoable } from '#server/undo';
import {
  namesMatch,
  splitRefundMark,
  withRefundMark,
} from '#shared/guapwise-refunds';

import {
  expectRefund,
  getRefundInfo,
  linkRefund,
  listRefunds,
  refundsFromTags,
  splitOffOwed,
  stopRefund,
  unlinkRefund,
} from './guapwise-refunds';

beforeEach(async () => {
  await global.emptyDatabase()();
  await loadMappings();
});

async function setup() {
  const bank = await db.insertAccount({ name: 'LCL' });
  const other = await db.insertAccount({ name: 'Revolut' });
  const shop = await db.insertPayee({ name: 'CB PAYPAL' });
  const bankRefund = await db.insertPayee({
    name: 'CARTE ANNUL./REGUL. PAYPAL',
  });
  const salary = await db.insertPayee({ name: 'Employer' });
  const group = await db.insertCategoryGroup({ name: 'Wants' });
  const fun = await db.insertCategory({ name: 'Fun', cat_group: group });
  const purchase = await db.insertTransaction({
    account: bank,
    amount: -1472,
    payee: shop,
    category: fun,
    date: '2026-11-11',
    notes: 'headphones',
  });
  const refund = await db.insertTransaction({
    account: bank,
    amount: 1472,
    payee: bankRefund,
    date: '2026-11-13',
  });
  // Same amount, other account, not refund-like: a worse match.
  const lookalike = await db.insertTransaction({
    account: other,
    amount: 1472,
    payee: salary,
    date: '2026-11-12',
  });
  return { bank, fun, purchase, refund, lookalike };
}

const run = <T>(fn: () => Promise<T>) => runMutator(fn);

async function notesOf(id: string) {
  return (await db.getTransaction(id))?.notes ?? null;
}

describe('refund marks', () => {
  it('adds, changes and removes the mark at the start of a note', () => {
    expect(withRefundMark('headphones', 'due')).toBe('Refund due · headphones');
    expect(withRefundMark('Refund due · headphones', 'done')).toBe(
      'Refunded · headphones',
    );
    expect(withRefundMark('Refunded · headphones', null)).toBe('headphones');
    expect(withRefundMark(null, 'refund')).toBe('Refund');
    expect(splitRefundMark('Music Store refund')).toBeNull();
    expect(splitRefundMark('Refunds galore')).toBeNull();
    expect(splitRefundMark('Part refunded · x')?.mark).toBe('part');
  });
});

describe('refund suggestions', () => {
  it('matches shop names across bank wording', () => {
    expect(namesMatch(['CB ZALANDO 12/11'], ['Refund from Zalando'])).toBe(
      true,
    );
    expect(
      namesMatch(['CB PAYPAL 11/11/26'], ['CARTE ANNUL./REGUL. PAYPAL']),
    ).toBe(true);
    expect(namesMatch(['Carte CB Fnac'], ['Carte CB Darty'])).toBe(false);
  });

  it('ignores small payments in that only share the account', async () => {
    const ids = await setup();
    await db.insertTransaction({
      account: ids.bank,
      amount: 300,
      payee: await db.insertPayee({ name: 'Friend paying me back' }),
      date: '2026-11-15',
    });
    const info = await getRefundInfo({ transactionId: ids.purchase });
    expect(
      info.kind === 'purchase' && info.status.candidates.map(c => c.amount),
    ).toEqual([1472, 1472]);
  });

  it('offers a bigger purchase from the same shop for a part refund', async () => {
    const ids = await setup();
    const airline = await db.insertPayee({ name: 'Aegean Airlines' });
    const ticket = await db.insertTransaction({
      account: ids.bank,
      amount: -30000,
      payee: airline,
      date: '2026-07-01',
    });
    await db.insertTransaction({
      account: ids.bank,
      amount: -30000,
      payee: await db.insertPayee({ name: 'Hotel' }),
      date: '2026-07-02',
    });
    const back = await db.insertTransaction({
      account: ids.bank,
      amount: 14444,
      payee: await db.insertPayee({ name: 'Refund from Aegean_web_' }),
      date: '2026-07-10',
    });
    const info = await getRefundInfo({ transactionId: back });
    expect(
      info.kind === 'refund' && info.options.map(o => o.purchase.id),
    ).toEqual([ticket]);
  });
});

describe('refunds', () => {
  it('marks a purchase as due and finds its refund', async () => {
    const ids = await setup();
    await run(() => expectRefund({ transactionId: ids.purchase }));
    expect(await notesOf(ids.purchase)).toBe('Refund due · headphones');

    const { open } = await listRefunds();
    expect(open).toHaveLength(1);
    expect(open[0].left).toBe(1472);
    // The bank's refund wording on the same account beats a lookalike.
    expect(open[0].candidates.map(c => c.id)).toEqual([
      ids.refund,
      ids.lookalike,
    ]);
  });

  it('links a refund: same category, marks on both, nothing left', async () => {
    const ids = await setup();
    await run(() => expectRefund({ transactionId: ids.purchase }));
    await run(() =>
      linkRefund({ purchaseId: ids.purchase, refundId: ids.refund }),
    );
    const refund = await db.getTransaction(ids.refund);
    expect(refund?.category).toBe(ids.fun);
    expect(refund?.notes).toBe('Refund');
    expect(await notesOf(ids.purchase)).toBe('Refunded · headphones');
    const list = await listRefunds();
    expect(list.open).toHaveLength(0);
    expect(list.done).toHaveLength(1);

    const info = await getRefundInfo({ transactionId: ids.refund });
    expect(info.kind === 'refund' && info.status?.purchase.id).toBe(
      ids.purchase,
    );
  });

  it('tracks a part refund and closes it when nothing more is coming', async () => {
    const ids = await setup();
    const part = await db.insertTransaction({
      account: ids.bank,
      amount: 500,
      payee: null,
      notes: 'remboursement partiel',
      date: '2026-11-20',
    });
    await run(() => expectRefund({ transactionId: ids.purchase }));
    await run(() => linkRefund({ purchaseId: ids.purchase, refundId: part }));
    expect(await notesOf(ids.purchase)).toBe('Part refunded · headphones');
    let { open } = await listRefunds();
    expect(open[0].left).toBe(972);

    await run(() => stopRefund({ purchaseId: ids.purchase }));
    ({ open } = await listRefunds());
    expect(open).toHaveLength(0);
    expect(await notesOf(ids.purchase)).toBe('Refunded · headphones');
  });

  it('links a refund that came without warning, and unlinks it', async () => {
    const ids = await setup();
    const info = await getRefundInfo({ transactionId: ids.refund });
    expect(info.kind).toBe('refund');
    expect(
      info.kind === 'refund' && info.options.map(o => o.purchase.id),
    ).toEqual([ids.purchase]);

    await run(() =>
      linkRefund({ purchaseId: ids.purchase, refundId: ids.refund }),
    );
    expect(await notesOf(ids.purchase)).toBe('Refunded · headphones');
    await run(() =>
      unlinkRefund({ purchaseId: ids.purchase, refundId: ids.refund }),
    );
    // Never marked as due, so it isn't tracked any more.
    expect(await notesOf(ids.purchase)).toBe('headphones');
    expect(await notesOf(ids.refund)).toBeFalsy();
    expect((await listRefunds()).hasRecords).toBe(false);
  });

  it('stops tracking a purchase with no refund', async () => {
    const ids = await setup();
    await run(() =>
      expectRefund({ transactionId: ids.purchase, amount: 1000 }),
    );
    expect((await listRefunds()).open[0].expected).toBe(1000);
    await run(() => stopRefund({ purchaseId: ids.purchase }));
    expect(await notesOf(ids.purchase)).toBe('headphones');
    expect((await listRefunds()).open).toHaveLength(0);
  });

  it('brings refunds over from flag tags', async () => {
    const ids = await setup();
    await db.updateTransaction({
      id: ids.purchase,
      notes: 'headphones #green',
    });
    await db.updateTransaction({ id: ids.refund, notes: '#yellow' });
    const pending = await db.insertTransaction({
      account: ids.bank,
      amount: -1999,
      category: ids.fun,
      date: '2026-11-29',
      notes: '#green',
    });

    const { tags } = await listRefunds();
    expect(tags.map(tag => tag.tag).sort()).toEqual(['green', 'yellow']);

    const result = await run(() =>
      refundsFromTags({ dueTag: 'green', doneTag: 'yellow' }),
    );
    expect(result).toEqual({ purchases: 2, linked: 1 });
    expect(await notesOf(ids.purchase)).toBe('Refunded · headphones');
    expect(await notesOf(ids.refund)).toBe('Refund');
    expect((await db.getTransaction(ids.refund))?.category).toBe(ids.fun);
    expect(await notesOf(pending)).toBe('Refund due');
    const { open } = await listRefunds();
    expect(open.map(status => status.purchase.id)).toEqual([pending]);
  });
});

describe('split off what others owe', () => {
  it('splits a group purchase and expects their part back', async () => {
    const ids = await setup();
    const { owedId } = await run(() =>
      splitOffOwed({ transactionId: ids.purchase, owed: 1000, who: 'Sam' }),
    );
    const parent = await db.getTransaction(ids.purchase);
    expect(parent?.is_parent).toBe(true);
    const children = await db.all<{
      id: string;
      amount: number;
      category: string;
      notes: string | null;
    }>(
      'SELECT id, amount, category, notes FROM v_transactions WHERE parent_id = ? ORDER BY amount',
      [ids.purchase],
    );
    expect(children.map(c => c.amount)).toEqual([-1000, -472]);
    expect(children.every(c => c.category === ids.fun)).toBe(true);
    expect(children[0].id).toBe(owedId);
    expect(children[0].notes).toBe('Refund due · Sam');
    expect(children[1].notes).toBe('headphones');

    const { open } = await listRefunds();
    expect(open.map(status => [status.purchase.id, status.left])).toEqual([
      [owedId, 1000],
    ]);
    // Their payback lands in the same category.
    await run(() => linkRefund({ purchaseId: owedId, refundId: ids.refund }));
    expect((await db.getTransaction(ids.refund))?.category).toBe(ids.fun);
  });

  it('expects the whole purchase back when others owe all of it', async () => {
    const ids = await setup();
    await run(() => splitOffOwed({ transactionId: ids.purchase, owed: 1472 }));
    expect((await db.getTransaction(ids.purchase))?.is_parent).toBe(false);
    expect(await notesOf(ids.purchase)).toBe('Refund due · headphones');
  });

  it('undoes the split and its refund due in one step', async () => {
    const ids = await setup();
    clearUndo();
    await run(() =>
      undoable(splitOffOwed)({ transactionId: ids.purchase, owed: 1000 }),
    );
    await run(() => undo());
    expect((await db.getTransaction(ids.purchase))?.is_parent).toBe(false);
    const children = await db.all(
      'SELECT id FROM v_transactions WHERE parent_id = ?',
      [ids.purchase],
    );
    expect(children).toHaveLength(0);
    expect((await listRefunds()).open).toHaveLength(0);
  });

  it('refuses amounts over the total and purchases already split', async () => {
    const ids = await setup();
    await expect(
      run(() => splitOffOwed({ transactionId: ids.purchase, owed: 2000 })),
    ).rejects.toThrow();
    await run(() => splitOffOwed({ transactionId: ids.purchase, owed: 500 }));
    await expect(
      run(() => splitOffOwed({ transactionId: ids.purchase, owed: 100 })),
    ).rejects.toThrow();
  });
});
