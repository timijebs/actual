import {
  bankNameKey,
  guessCategory,
  guessPayee,
  guessTransferAccount,
  isForDate,
  isSameName,
  matchBills,
  matchTransfers,
  tidyPayeeName,
} from './guapwise-smart-sync';
import type { OpenBill, PastEntry } from './guapwise-smart-sync';

let nextId = 0;
function entry(overrides: Partial<PastEntry> = {}): PastEntry {
  return {
    id: `e${nextId++}`,
    date: '2026-12-01',
    account: 'lcl',
    amount: -1000,
    payee: null,
    payeeName: null,
    bankName: null,
    category: null,
    schedule: null,
    transferAccount: null,
    ...overrides,
  };
}

describe('bank names', () => {
  it('keeps what stays the same between two purchases', () => {
    expect(bankNameKey('CARTE 02/07/26 AUCHAN 1503 4 CB*9846')).toBe('auchan');
    expect(bankNameKey('Auchan 1503')).toBe('auchan');
    expect(bankNameKey('PRLV SEPA HABITAT DU SUD SA, ****3487, RUM X12')).toBe(
      'habitat sud',
    );
    expect(bankNameKey('CAFÉ SELF\\TOULOUSE\\ FR')).toBe('cafe self');
    expect(bankNameKey('CLAUDE.AI SUBSCRIPTION')).toBe(
      'claude ai subscription',
    );
  });

  it('falls back to the noise when there is nothing else', () => {
    expect(bankNameKey('VIREMENT SEPA')).toBe('virement sepa');
    expect(bankNameKey(null)).toBe('');
  });

  it('sees one shop behind two ways of writing it', () => {
    expect(isSameName('CARTE 09/07 CARREFOUR LABEGE CB*83', 'Carrefour')).toBe(
      true,
    );
    expect(isSameName('PETIT CAFE BORDI CB*98', 'Petit Cafe Bording')).toBe(
      true,
    );
    expect(isSameName('FREE MOBILE', 'Free')).toBe(true);
    expect(isSameName('UBER EATS PARIS', 'Uber')).toBe(false);
    expect(isSameName('Lidl', 'Aldi')).toBe(false);
  });
});

describe('real bank formats', () => {
  it('finds the shop between the card and its holder', () => {
    const booked =
      'CARTE 0123456 CB PETIT CAFE BORD 29/11/26 AB CD ADA EXAMPLE';
    expect(bankNameKey(booked)).toBe('petit cafe bord');
    expect(bankNameKey('CB PETIT CAFE BORD 29/11/26')).toBe('petit cafe bord');
    expect(bankNameKey('CARTE 0123456 CB PAYPAL *FONIKA L 19/11/26 AB')).toBe(
      'fonika',
    );
    expect(bankNameKey('CARTE 19/07/26 PAYPAL *FONIKA CB*83')).toBe('fonika');
    expect(bankNameKey('CB PAYPAL 05/12/26')).toBe('paypal');
  });
});

describe('tidyPayeeName', () => {
  it('leaves names alone and reads bank codes', () => {
    expect(tidyPayeeName('Applis Metrova')).toBe('Applis Metrova');
    expect(tidyPayeeName('La Poste')).toBe('La Poste');
    expect(tidyPayeeName('CB INCONNU SHOP 27/12/26')).toBe('Inconnu Shop');
    expect(tidyPayeeName('Payment from Marie Autre')).toBe('Marie Autre');
    expect(tidyPayeeName('Top-up by *9846')).toBe('Top-up by *9846');
  });
});

describe('guessPayee', () => {
  it('repeats the name chosen last time', () => {
    const past = [
      entry({ payee: 'food', bankName: 'CARTE 01/11 SNC TOFAN CB*1' }),
      entry({ payee: 'raw', bankName: 'CARTE 01/10 SNC TOFAN CB*1' }),
    ];
    expect(guessPayee('CARTE 24/12 SNC TOFAN CB*1', -500, past)).toBe('food');
  });

  it('does not pass on an old bank text with a date in it', () => {
    const past = [
      entry({ payee: 'raw', payeeName: 'CB SHOP 01/11', bankName: 'CB SHOP' }),
    ];
    expect(guessPayee('CB SHOP 24/12', -500, past)).toBe(null);
  });

  it('finds a known shop in the bank text, the longest name first', () => {
    const past = [
      entry({ payee: 'uber', payeeName: 'Uber' }),
      entry({ payee: 'eats', payeeName: 'Uber Eats' }),
    ];
    expect(guessPayee('CB UBER EATS 24/12', -500, past)).toBe('eats');
    expect(guessPayee('CB UBER TRIP 24/12', -500, past)).toBe('uber');
    expect(guessPayee('CB SNCF 24/12', -500, past)).toBe(null);
  });
});

describe('guessTransferAccount', () => {
  it('asks for two in a row', () => {
    const saved = () =>
      entry({ bankName: 'VIR TRADE REPUBLIC', transferAccount: 'tr' });
    expect(guessTransferAccount('VIR TRADE REPUBLIC', -100, [saved()])).toBe(
      null,
    );
    expect(
      guessTransferAccount('VIR TRADE REPUBLIC', -100, [saved(), saved()]),
    ).toBe('tr');
  });
});

describe('guessCategory', () => {
  const shop = (category: string, amount = -1000) =>
    entry({ payee: 'shop', category, amount });
  const now = { payee: 'shop', bankName: null, amount: -2350 };

  it('learns from a single choice', () => {
    expect(guessCategory(now, [shop('food')])).toBe('food');
  });

  it('follows a change of mind once it is repeated', () => {
    expect(guessCategory(now, [shop('home'), shop('home'), shop('food')])).toBe(
      'home',
    );
  });

  it('uses the clear majority, and nothing when it is mixed', () => {
    expect(
      guessCategory(now, [
        shop('home'),
        shop('food'),
        shop('food'),
        shop('food'),
      ]),
    ).toBe('food');
    expect(guessCategory(now, [shop('home'), shop('food')])).toBe(null);
  });

  it('knows a subscription by its price', () => {
    const past = [
      shop('home', -4500),
      shop('fun', -699),
      shop('food', -1200),
      shop('fun', -699),
    ];
    expect(guessCategory({ ...now, amount: -699 }, past)).toBe('fun');
  });

  it('never takes a refund for a purchase, or the other way round', () => {
    expect(guessCategory({ ...now, amount: 500 }, [shop('food')])).toBe(null);
  });
});

describe('matchTransfers', () => {
  const findTransferHalf = (
    one: Parameters<typeof matchTransfers>[0][number],
    others: Parameters<typeof matchTransfers>[1],
    where: Parameters<typeof matchTransfers>[2],
  ) => matchTransfers([one], others, where)[0]?.[1] ?? null;

  const context = {
    accountNames: new Map([
      ['lcl', 'LCL Current'],
      ['rev', 'Revolut'],
    ]),
    past: [] as PastEntry[],
  };
  const half = (overrides: Partial<PastEntry>) => ({
    ...entry(overrides),
    notes: null,
  });

  it('links a top-up that names the other account', () => {
    const out = half({ amount: -5000, bankName: 'CB REVOLUT**1234* 24/12' });
    const into = half({
      account: 'rev',
      amount: 5000,
      date: '2026-12-03',
      bankName: 'Top-up by *9846',
    });
    expect(findTransferHalf(out, [into], context)).toBe(into.id);
    expect(findTransferHalf(into, [out], context)).toBe(out.id);
  });

  it('links when the same person is on both sides', () => {
    const out = half({
      account: 'rev',
      amount: -3000,
      bankName: 'To Ada Example-Person',
    });
    const into = half({
      amount: 3000,
      bankName: 'VIR INST EXAMPLE PERSON ADA',
    });
    expect(findTransferHalf(into, [out], context)).toBe(out.id);
  });

  it('links what was a transfer there before', () => {
    const past = [
      entry({ bankName: 'VIR PERM EPARGNE', transferAccount: 'rev' }),
    ];
    const out = half({ bankName: 'VIR PERM EPARGNE', category: 'food' });
    const into = half({ account: 'rev', amount: 1000, bankName: 'Payment' });
    expect(findTransferHalf(out, [into], { ...context, past })).toBe(into.id);
  });

  it('leaves two people, shops and refunds alone', () => {
    const toFriend = half({
      account: 'rev',
      amount: -2000,
      bankName: 'To Freddy Friend',
    });
    const fromOther = half({ amount: 2000, bankName: 'VIR SEPA MARIE AUTRE' });
    expect(findTransferHalf(fromOther, [toFriend], context)).toBe(null);

    const buy = half({ amount: -2000, bankName: 'CARTE 24/12 AUCHAN CB*1' });
    const refund = half({
      account: 'rev',
      amount: 2000,
      bankName: 'Refund from Zara',
    });
    expect(findTransferHalf(buy, [refund], context)).toBe(null);
  });

  it('gives each entry its own half when amounts repeat', () => {
    const past = [
      entry({ bankName: 'VIR INST ADA EXAMPLE', transferAccount: 'rev' }),
      entry({ bankName: 'VIR INST CANTEEN PASS', category: 'food' }),
      entry({
        account: 'rev',
        amount: 500,
        bankName: 'Payment from Ada Example',
        transferAccount: 'lcl',
      }),
    ];
    const canteen = half({ amount: -2000, bankName: 'VIR INST CANTEEN PASS' });
    const out = half({ amount: -2000, bankName: 'VIR INST ADA EXAMPLE' });
    const into = half({
      account: 'rev',
      amount: 2000,
      bankName: 'Payment from Ada Example',
    });
    expect(
      matchTransfers([canteen, out], [canteen, out, into], {
        ...context,
        past,
      }),
    ).toEqual([[out.id, into.id]]);
  });

  it('needs the same amount, close in time, in another account', () => {
    const out = half({ amount: -5000, bankName: 'CB REVOLUT' });
    const base = { account: 'rev', amount: 5000, bankName: 'Top-up' };
    expect(
      findTransferHalf(
        out,
        [
          half({ ...base, amount: 5001 }),
          half({ ...base, date: '2026-12-09' }),
          half({ ...base, account: 'lcl' }),
        ],
        context,
      ),
    ).toBe(null);
  });
});

describe('matchBills', () => {
  const bill = (overrides: Partial<OpenBill> = {}): OpenBill => ({
    id: 'bill',
    account: 'lcl',
    payee: 'claude',
    names: ['Claude'],
    amountFrom: -2160,
    amountTo: -2160,
    dueDate: '2026-12-25',
    nextDate: '2027-01-25',
    ...overrides,
  });
  const paid = (overrides: Partial<PastEntry> = {}) =>
    entry({ date: '2026-12-28', amount: -2160, payee: 'x', ...overrides });

  it('accepts another price and day when the name fits', () => {
    const payment = paid({ amount: -2215, bankName: 'CLAUDE.AI SUBSCRIPTION' });
    expect(matchBills([bill()], [payment], [payment])).toEqual([
      { bill: 'bill', payment: payment.id },
    ]);
  });

  it('knows a bill by one long word when the price is close', () => {
    const payment = paid({ amount: -2215, bankName: 'Anthropic* Sub' });
    const claude = bill({ names: ['Anthropic Claude'] });
    expect(matchBills([claude], [payment], [])).toHaveLength(1);
  });

  it('accepts another name when the price fits and nothing rivals it', () => {
    const payment = paid({ bankName: 'PRLV SEPA ANTHROPIC' });
    expect(matchBills([bill()], [payment], [payment])).toHaveLength(1);

    const rival = paid({ bankName: 'PRLV SEPA OTHER' });
    expect(matchBills([bill()], [payment, rival], [])).toEqual([]);
  });

  it('does not take a purchase in a shop you use for other things', () => {
    const payment = paid({ payee: 'auchan', bankName: 'AUCHAN' });
    const before = paid({ payee: 'auchan', bankName: 'AUCHAN', amount: -500 });
    expect(matchBills([bill()], [payment], [payment, before])).toEqual([]);
  });

  it('knows a price to the cent in the category of the bill, in such a shop', () => {
    const pass = bill({ amountFrom: -998, amountTo: -998, category: 'bus' });
    const bikes = { payee: 'velo', bankName: 'CB VELO TOULOUSE' };
    const ride = paid({ ...bikes, amount: -300, category: 'bus' });
    const payment = paid({ ...bikes, amount: -998, category: 'bus' });
    const all = [ride, payment];
    expect(matchBills([pass], all, all)).toEqual([
      { bill: 'bill', payment: payment.id },
    ]);
    const elsewhere = { ...payment, category: 'fun' };
    expect(matchBills([pass], [elsewhere], [ride, elsewhere])).toEqual([]);
  });

  it('remembers what the bank called it the last time', () => {
    const shop = { payee: 'velo', bankName: 'CB VELO TOULOUSE' };
    const before = paid({ ...shop, schedule: 'bill', date: '2026-11-26' });
    const payment = paid({ ...shop, amount: -2300 });
    expect(matchBills([bill()], [payment], [payment, before])).toHaveLength(1);
    expect(matchBills([bill()], [payment], [payment])).toEqual([]);
  });

  it('keeps to the account, the direction and the days around it', () => {
    const name = { bankName: 'CLAUDE.AI' };
    const wrong = [
      paid({ ...name, account: 'rev' }),
      paid({ ...name, amount: 2160 }),
      paid({ ...name, date: '2026-12-15' }),
      paid({ ...name, date: '2027-01-10' }),
      paid({ ...name, amount: -9000 }),
    ];
    expect(matchBills([bill()], wrong, [])).toEqual([]);
  });

  it('uses each payment for one bill only', () => {
    const payment = paid({ bankName: 'CLAUDE.AI' });
    const matches = matchBills([bill(), bill({ id: 'other' })], [payment], []);
    expect(matches).toHaveLength(1);
  });
});

describe('isForDate', () => {
  const bill = { dueDate: '2026-12-26', nextDate: '2027-01-26' };

  it('tells the month a payment is for', () => {
    expect(isForDate(bill, '2026-12-28')).toBe(true);
    expect(isForDate(bill, '2026-12-20')).toBe(true);
    expect(isForDate(bill, '2026-11-27')).toBe(false);
    expect(isForDate(bill, '2027-01-25')).toBe(false);
    expect(isForDate({ ...bill, nextDate: null }, '2027-02-25')).toBe(true);
  });
});
