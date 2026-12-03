import { useMemo } from 'react';

import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import { useQuery } from '@tanstack/react-query';

import { createAgeOfMoneySpreadsheet } from '#components/reports/spreadsheets/age-of-money-spreadsheet';
import type { AgeOfMoneyData } from '#components/reports/spreadsheets/age-of-money-spreadsheet';
import { useReport } from '#components/reports/useReport';
import { useCategories } from '#hooks/useCategories';
import { aqlQuery } from '#queries/aqlQuery';

import type {
  CategoryMeta,
  GroupMeta,
  MonthAccountRow,
  MonthCategoryRow,
} from './reflectData';

export type ReflectFilters = {
  start: string;
  end: string;
  /** null means every account. */
  accountIds: string[] | null;
  /** null means every category. */
  categoryIds: string[] | null;
};

/** Month of the first transaction in the budget (YYYY-MM). */
export function useEarliestMonth() {
  const { data } = useQuery({
    queryKey: ['guapwise-reflect', 'earliest'],
    queryFn: async () => {
      const earliest = await send('get-earliest-transaction');
      return earliest
        ? monthUtils.monthFromDate(earliest.date)
        : monthUtils.currentMonth();
    },
  });
  return data ?? monthUtils.currentMonth();
}

/** Category and group names, keyed by id, for the aggregation helpers. */
export function useCategoryMeta() {
  const { data } = useCategories();
  return useMemo(() => {
    const categories = new Map<string, CategoryMeta>();
    const groups = new Map<string, GroupMeta>();
    for (const group of data?.grouped ?? []) {
      groups.set(group.id, { id: group.id, name: group.name });
      for (const category of group.categories ?? []) {
        categories.set(category.id, {
          id: category.id,
          name: category.name,
          group: group.id,
          isIncome: !!group.is_income,
        });
      }
    }
    return { categories, groups, grouped: data?.grouped ?? [] };
  }, [data]);
}

function accountFilter(accountIds: string[] | null) {
  return accountIds ? [{ account: { $oneof: accountIds } }] : [];
}

/**
 * Sum of on-budget, categorised money per month and category. Transfers
 * between budget accounts have no category, so they never show up here.
 */
export function useCategoryRows(filters: ReflectFilters) {
  const { start, end, accountIds, categoryIds } = filters;
  const { data } = useQuery({
    queryKey: [
      'guapwise-reflect',
      'categories',
      start,
      end,
      accountIds,
      categoryIds,
    ],
    gcTime: 0,
    queryFn: async () => {
      const query = q('transactions')
        .filter({
          $and: [
            { date: { $gte: monthUtils.firstDayOfMonth(start) } },
            { date: { $lte: monthUtils.lastDayOfMonth(end) } },
            { 'account.offbudget': false },
            { category: { $ne: null } },
            ...accountFilter(accountIds),
            ...(categoryIds ? [{ category: { $oneof: categoryIds } }] : []),
          ],
        })
        .groupBy([{ $month: '$date' }, 'category'])
        .select([
          { month: { $month: '$date' } },
          'category',
          { amount: { $sum: '$amount' } },
        ]);
      const { data } = await aqlQuery(query);
      return data as MonthCategoryRow[];
    },
  });
  return data ?? null;
}

/** Sum of money per month and account, from the first transaction up to `end`. */
export function useAccountRows(filters: ReflectFilters) {
  const { end, accountIds } = filters;
  const { data } = useQuery({
    queryKey: ['guapwise-reflect', 'accounts', end, accountIds],
    gcTime: 0,
    queryFn: async () => {
      const query = q('transactions')
        .filter({
          $and: [
            { date: { $lte: monthUtils.lastDayOfMonth(end) } },
            ...accountFilter(accountIds),
          ],
        })
        .groupBy(['account', { $month: '$date' }])
        .select([
          'account',
          { month: { $month: '$date' } },
          { amount: { $sum: '$amount' } },
        ]);
      const { data } = await aqlQuery(query);
      return data as MonthAccountRow[];
    },
  });
  return data ?? null;
}

/** Age of Money, using Actual's own first-in-first-out calculation. */
export function useAgeOfMoney(filters: ReflectFilters) {
  const { start, end, accountIds } = filters;
  const getData = useMemo(
    () =>
      createAgeOfMoneySpreadsheet({
        start,
        end,
        conditions: accountIds
          ? [{ field: 'account', op: 'oneOf', value: accountIds, type: 'id' }]
          : [],
        granularity: 'monthly',
      }),
    [start, end, accountIds],
  );
  return useReport<AgeOfMoneyData>('guapwise_age_of_money', getData);
}
