/**
 * GuapWise: the SQL function GW_BUDGET_AMOUNT(account, date, amount), which
 * gives an amount in the budget's currency for accounts kept in another one.
 * The database layer only knows the name; what it works out is filled in by
 * server/budget/guapwise-exchange.ts once the budget's rates are known.
 */
type BudgetAmount = (account: string, date: number, amount: number) => number;

const unchanged: BudgetAmount = (_account, _date, amount) => amount;

let current: BudgetAmount = unchanged;

export function setBudgetAmount(convert: BudgetAmount | null) {
  current = convert ?? unchanged;
}

export function budgetAmount(account: string, date: number, amount: number) {
  return current(account, date, amount);
}
