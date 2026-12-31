/**
 * A small made-up budget, as the app people come from would export it.
 * In a browser run by Playwright the app always thinks it is 1 January 2017
 * (`Platform.isPlaywright`), so the numbers are the same on any day:
 *
 *   Bank 2,404.25 + Savings 500.00 = 2,904.25 in the budget
 *   Groceries 269.50, Rent 700.00, Fun -45.25, Trips 0.00
 *   Unassigned 1,980.00 (the categories and Unassigned add up to 2,904.25)
 */
const LAST_MONTH = '2016-12-01';
const THIS_MONTH = '2017-01-01';

const account = (
  name: string,
  type: string,
  on_budget: boolean,
  balance: number,
) => ({
  id: name,
  name,
  type,
  on_budget,
  closed: false,
  note: null,
  balance,
  cleared_balance: balance,
  uncleared_balance: 0,
  transfer_payee_id: `to-${name}`,
  deleted: false,
});

const group = (id: string, name: string) => ({
  id,
  name,
  hidden: false,
  deleted: false,
});

const category = (name: string, category_group_id: string) => ({
  id: name,
  name,
  category_group_id,
  hidden: false,
  deleted: false,
  budgeted: 0,
  activity: 0,
  balance: 0,
});

const payment = (
  account_id: string,
  date: string,
  amount: number,
  payee_id: string,
  fields: Record<string, unknown> = {},
) => ({
  id: `${account_id}-${date}-${amount}-${payee_id}`,
  account_id,
  date,
  amount,
  memo: null,
  cleared: 'cleared',
  approved: true,
  payee_id,
  category_id: null,
  transfer_account_id: null,
  transfer_transaction_id: null,
  import_id: null,
  deleted: false,
  ...fields,
});

const categories = [
  category('Groceries', 'needs'),
  category('Rent', 'needs'),
  category('Fun', 'wants'),
  category('Trips', 'wants'),
];

/** Per category: assigned, spent and left, in thousandths. */
const month = (
  date: string,
  to_be_budgeted: number,
  numbers: Record<string, [number, number, number]>,
) => ({
  month: date,
  note: null,
  income: 0,
  budgeted: 0,
  activity: 0,
  to_be_budgeted,
  deleted: false,
  categories: categories.map(entry => {
    const [budgeted, activity, balance] = numbers[entry.name];
    return { ...entry, budgeted, activity, balance };
  }),
});

export function madeUpBudget(): string {
  const saving = `Bank-${LAST_MONTH}--500000-to-Savings`;
  const saved = `Savings-${LAST_MONTH}-500000-to-Bank`;

  return JSON.stringify({
    data: {
      budget: {
        id: 'made-up',
        name: 'Made-up budget',
        currency_format: {
          iso_code: 'EUR',
          example_format: '123,456.78',
          decimal_digits: 2,
          decimal_separator: '.',
          symbol_first: true,
          group_separator: ',',
          currency_symbol: '€',
          display_symbol: false,
        },
        accounts: [
          account('Bank', 'checking', true, 2404250),
          account('Savings', 'savings', true, 500000),
        ],
        payees: [
          { id: 'work', name: 'Work', deleted: false },
          { id: 'shop', name: 'Corner shop', deleted: false },
          { id: 'landlord', name: 'Landlord', deleted: false },
          { id: 'cinema', name: 'Cinema', deleted: false },
          ...['Bank', 'Savings'].map(name => ({
            id: `to-${name}`,
            name: `Transfer : ${name}`,
            transfer_account_id: name,
            deleted: false,
          })),
        ],
        payee_locations: [],
        category_groups: [
          group('internal', 'Internal Master Category'),
          group('needs', 'Needs'),
          group('wants', 'Wants'),
        ],
        categories: [
          {
            ...category('inflow', 'internal'),
            name: 'Inflow: Ready to Assign',
          },
          ...categories,
        ],
        transactions: [
          payment('Bank', LAST_MONTH, 2000000, 'work', {
            category_id: 'inflow',
          }),
          payment('Bank', LAST_MONTH, -250000, 'shop', {
            category_id: 'Groceries',
          }),
          payment('Bank', LAST_MONTH, -700000, 'landlord', {
            category_id: 'Rent',
          }),
          payment('Bank', LAST_MONTH, -500000, 'to-Savings', {
            transfer_account_id: 'Savings',
            transfer_transaction_id: saved,
          }),
          payment('Savings', LAST_MONTH, 500000, 'to-Bank', {
            transfer_account_id: 'Bank',
            transfer_transaction_id: saving,
          }),
          payment('Bank', THIS_MONTH, 2000000, 'work', {
            category_id: 'inflow',
          }),
          payment('Bank', THIS_MONTH, -80500, 'shop', {
            category_id: 'Groceries',
          }),
          payment('Bank', THIS_MONTH, -65250, 'cinema', {
            category_id: 'Fun',
          }),
        ],
        subtransactions: [],
        scheduled_transactions: [],
        scheduled_subtransactions: [],
        months: [
          month(LAST_MONTH, 1000000, {
            Groceries: [300000, -250000, 50000],
            Rent: [700000, -700000, 0],
            Fun: [0, 0, 0],
            Trips: [0, 0, 0],
          }),
          month(THIS_MONTH, 1980000, {
            Groceries: [300000, -80500, 269500],
            Rent: [700000, 0, 700000],
            Fun: [20000, -65250, -45250],
            Trips: [0, 0, 0],
          }),
        ],
      },
      server_knowledge: 1,
    },
  });
}
