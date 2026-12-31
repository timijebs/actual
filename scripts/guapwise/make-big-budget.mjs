#!/usr/bin/env node
// Writes a made-up budget with years of data, as an export file the app can
// import, to see how GuapWise behaves when it is no longer new.
//
//   node scripts/guapwise/make-big-budget.mjs big.json [years] [payments a month]
//   node scripts/guapwise/load-budget.mjs ynab big.json shot.png
//
// The same arguments always give the same budget (for the same month).
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const [out = 'big.json', yearsArg = '10', perMonthArg = '170'] =
  process.argv.slice(2);
const years = Number(yearsArg);
const perMonth = Number(perMonthArg);

let seed = 42;
function random() {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
}
const between = (low, high) => low + Math.floor(random() * (high - low + 1));
const pick = list => list[Math.floor(random() * list.length)];
const id = () => randomUUID();
const pad = number => String(number).padStart(2, '0');

const now = new Date();
const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const firstYear = now.getFullYear() - years;
const months = [];
for (let i = 0; i <= years * 12; i++) {
  const month = now.getMonth() + i;
  months.push(`${firstYear + Math.floor(month / 12)}-${pad((month % 12) + 1)}`);
}

const accounts = [
  ['Everyday account', 'checking', true, false],
  ['Joint account', 'checking', true, false],
  ['Card', 'creditCard', true, false],
  ['Cash', 'cash', true, false],
  ['Savings', 'savings', true, false],
  ['Rainy day', 'savings', true, false],
  ['Old bank', 'checking', true, true],
  ['Investments', 'otherAsset', false, false],
  ['Student loan', 'otherLiability', false, false],
].map(([name, type, on_budget, closed]) => ({
  id: id(),
  name,
  type,
  on_budget,
  closed,
  note: null,
  deleted: false,
  transfer_payee_id: id(),
  debt_interest_rates: {},
  debt_minimum_payments: {},
  debt_escrow_amounts: {},
}));

const groupNames = {
  Home: ['Rent', 'Power', 'Water', 'Internet', 'Phone', 'Home insurance'],
  Food: ['Groceries', 'Eating out', 'Coffee', 'Work lunches'],
  'Getting around': ['Train', 'Fuel', 'Car insurance', 'Car repairs', 'Taxi'],
  Family: ['School', 'Childcare', 'Clothes', 'Pocket money', 'Pets', 'Gifts'],
  Health: ['Doctor', 'Pharmacy', 'Gym', 'Dentist', 'Glasses'],
  Fun: ['Films', 'Games', 'Books', 'Concerts', 'Hobbies', 'Subscriptions'],
  'Later on': ['Holiday', 'Birthdays', 'New laptop', 'Emergency', 'Taxes'],
  Other: ['Bank fees', 'Haircut', 'Charity', 'Laundry', 'Mystery'],
};
const internalGroup = {
  id: id(),
  name: 'Internal Master Category',
  hidden: false,
  internal: true,
  deleted: false,
};
const category = (name, group) => ({
  id: id(),
  name,
  category_group_id: group.id,
  hidden: false,
  internal: group.internal,
  note: null,
  budgeted: 0,
  activity: 0,
  balance: 0,
  goal_type: null,
  goal_target: 0,
  goal_target_month: null,
  goal_day: null,
  goal_cadence: null,
  goal_cadence_frequency: null,
  goal_needs_whole_amount: null,
  goal_creation_month: null,
  goal_snoozed_at: null,
  deleted: false,
});
const income = category('Inflow: Ready to Assign', internalGroup);
const groups = [internalGroup];
const categories = [income, category('Uncategorized', internalGroup)];
const spending = [];
for (const [name, names] of Object.entries(groupNames)) {
  const group = {
    id: id(),
    name,
    hidden: false,
    internal: false,
    deleted: false,
  };
  groups.push(group);
  for (const child of names) {
    const one = category(child, group);
    one.usual = between(10, 150) * 1000;
    if (random() < 0.6) {
      one.goal_type = 'NEED';
      one.goal_target = one.usual;
      one.goal_cadence = 1;
      one.goal_cadence_frequency = 1;
      one.goal_needs_whole_amount = true;
      one.goal_creation_month = `${months[0]}-01`;
    }
    categories.push(one);
    spending.push(one);
  }
}

const payee = (name, transfer_account_id = null, payeeId = id()) => ({
  id: payeeId,
  name,
  transfer_account_id,
  deleted: false,
});
const payees = accounts.map(account =>
  payee(`Transfer : ${account.name}`, account.id, account.transfer_payee_id),
);
const starting = payee('Starting Balance');
const employer = payee('Employer');
payees.push(starting, employer);
const first = ['Green', 'Corner', 'City', 'Blue', 'Little', 'Grand', 'Old'];
const second = ['Market', 'Bakery', 'Garage', 'Studio', 'Kitchen', 'Books'];
const shops = Array.from({ length: years * 90 }, (_, i) =>
  payee(`${pick(first)} ${pick(second)} ${i + 1}`),
);
payees.push(...shops);

const transactions = [];
const subtransactions = [];
function add(date, account, amount, who, categoryId, extra = {}) {
  if (date > today) {
    return null;
  }
  const one = {
    id: id(),
    date,
    amount,
    memo: null,
    cleared: date.slice(0, 7) < months.at(-2) ? 'reconciled' : 'cleared',
    approved: true,
    flag_color: null,
    account_id: account.id,
    payee_id: who.id,
    category_id: categoryId,
    transfer_account_id: null,
    transfer_transaction_id: null,
    matched_transaction_id: null,
    import_id: null,
    debt_transaction_type: null,
    deleted: false,
    ...extra,
  };
  transactions.push(one);
  return one;
}

for (const account of accounts) {
  const amount = account.name === 'Student loan' ? -18000000 : 1500000;
  add(
    `${months[0]}-01`,
    account,
    amount,
    starting,
    account.on_budget ? income.id : null,
  );
}
const open = accounts.filter(a => a.on_budget && !a.closed);
for (const month of months) {
  add(`${month}-01`, accounts[0], 2900000, employer, income.id);
  add(`${month}-15`, accounts[1], 1700000, employer, income.id);
  for (let i = 0; i < perMonth; i++) {
    const date = `${month}-${pad(between(1, 28))}`;
    const roll = random();
    if (roll < 0.04) {
      const [from, to] = [pick(open), pick(accounts.slice(0, 6))];
      if (from !== to && date <= today) {
        const amount = between(20, 400) * 1000;
        const payeeOf = account => ({ id: account.transfer_payee_id });
        const a = add(date, from, -amount, payeeOf(to), null);
        const b = add(date, to, amount, payeeOf(from), null);
        a.transfer_account_id = to.id;
        a.transfer_transaction_id = b.id;
        b.transfer_account_id = from.id;
        b.transfer_transaction_id = a.id;
      }
    } else if (roll < 0.07) {
      const parts = [between(300, 4000) * 10, between(300, 4000) * 10];
      const total = -(parts[0] + parts[1]);
      const parent = add(date, pick(open), total, pick(shops), null);
      for (const part of parent ? parts : []) {
        subtransactions.push({
          id: id(),
          transaction_id: parent.id,
          amount: -part,
          memo: null,
          payee_id: null,
          category_id: pick(spending).id,
          transfer_account_id: null,
          deleted: false,
        });
      }
    } else {
      const extra = random() < 0.15 ? { memo: 'Paid with the phone' } : {};
      const amount = -between(150, 4500) * 10;
      const account = random() < 0.6 ? accounts[0] : pick(open);
      add(date, account, amount, pick(shops), pick(spending).id, extra);
    }
  }
}

const scheduled = spending.slice(0, 18).map((one, i) => ({
  id: id(),
  date_first: `${months.at(-1)}-${pad(i + 1)}`,
  date_next: new Date(Date.now() + (i + 1) * 86400000)
    .toISOString()
    .slice(0, 10),
  frequency: 'monthly',
  amount: -one.usual,
  memo: null,
  flag_color: null,
  account_id: accounts[i % 2].id,
  payee_id: shops[i].id,
  category_id: one.id,
  transfer_account_id: null,
  deleted: false,
}));

const budget = {
  id: id(),
  name: `Big budget ${years}y`,
  first_month: `${months[0]}-01`,
  last_month: `${months.at(-1)}-01`,
  date_format: { format: 'DD/MM/YYYY' },
  currency_format: {
    iso_code: 'EUR',
    decimal_digits: 2,
    decimal_separator: ',',
    symbol_first: false,
    group_separator: ' ',
    currency_symbol: '€',
    display_symbol: true,
  },
  accounts,
  payees,
  payee_locations: [],
  category_groups: groups,
  categories: categories.map(category => {
    const copy = { ...category };
    delete copy.usual;
    return copy;
  }),
  months: [...months].reverse().map(month => ({
    month: `${month}-01`,
    note: null,
    deleted: false,
    categories: categories.map(({ usual = 0, ...rest }) => ({
      ...rest,
      budgeted: Math.round((usual * between(70, 110)) / 100),
    })),
  })),
  transactions,
  subtransactions,
  scheduled_transactions: scheduled,
  scheduled_subtransactions: [],
};
writeFileSync(out, JSON.stringify({ data: { budget } }));
console.log(
  `${out}: ${transactions.length} transactions, ${months.length} months, ${spending.length} categories, ${payees.length} payees`,
);
