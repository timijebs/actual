import { getNextDateAfter } from '@actual-app/core/shared/schedules';
import type {
  RecurConfig,
  RuleActionEntity,
} from '@actual-app/core/types/models';

import {
  actionValue,
  changedDateValue,
  repeatKeyFor,
  withActionValue,
} from './scheduledPayment';

const endOfMonth: RecurConfig = {
  start: '2026-12-31',
  frequency: 'monthly',
  interval: 1,
  patterns: [],
  skipWeekend: false,
  weekendSolveMode: 'after',
  endMode: 'after_n_occurrences',
  endOccurrences: 12,
};

describe('the date of a scheduled payment', () => {
  it('stays as it is when only something else changed', () => {
    expect(
      changedDateValue({
        repeat: 'monthly',
        date: '2027-02-28',
        current: endOfMonth,
        nextDate: '2027-02-28',
      }),
    ).toBeNull();
    expect(
      changedDateValue({
        repeat: 'never',
        date: '2027-02-28',
        current: '2027-02-28',
        nextDate: '2027-02-28',
      }),
    ).toBeNull();
  });

  it('counts the times it already happened when it moves', () => {
    // 31 Dec and 31 Jan are done
    expect(
      changedDateValue({
        repeat: 'monthly',
        date: '2027-03-02',
        current: endOfMonth,
        nextDate: '2027-02-28',
      }),
    ).toMatchObject({ start: '2027-03-02', patterns: [], endOccurrences: 10 });
  });

  it('keeps the 31st when only the repeat changes in a short month', () => {
    const value = changedDateValue({
      repeat: 'every-other-month',
      date: '2027-02-28',
      current: { ...endOfMonth, endMode: 'never' },
      nextDate: '2027-02-28',
    });
    const date = { op: 'is', field: 'date', value };
    expect(getNextDateAfter(date, '2027-02-28')).toBe('2027-04-30');
    expect(getNextDateAfter(date, '2027-06-30')).toBe('2027-08-31');
    expect(repeatKeyFor(value as RecurConfig)).toBe('every-other-month');
  });

  it('still calls other patterns custom', () => {
    expect(
      repeatKeyFor({ ...endOfMonth, patterns: [{ type: 'day', value: -1 }] }),
    ).toBe('custom');
    expect(
      repeatKeyFor({ ...endOfMonth, patterns: [{ type: 'FR', value: 1 }] }),
    ).toBe('custom');
  });
});

describe('the category and memo of a scheduled payment', () => {
  const part: RuleActionEntity = {
    op: 'set',
    field: 'category',
    value: 'food',
    options: { splitIndex: 1 },
  };
  const link: RuleActionEntity = { op: 'link-schedule', value: 'bill' };
  const memo: RuleActionEntity = {
    op: 'set',
    field: 'notes',
    value: 'Groceries',
    options: { splitIndex: 0 },
  };

  it('leaves the parts of a split alone', () => {
    const actions = [link, memo, part];
    expect(actionValue(actions, 'category')).toBe('');
    expect(actionValue(actions, 'notes')).toBe('Groceries');
    expect(withActionValue(actions, 'category', '')).toEqual(actions);
    expect(withActionValue(actions, 'notes', 'Shop')).toEqual([
      link,
      part,
      { op: 'set', field: 'notes', value: 'Shop' },
    ]);
  });

  it('sets, changes and clears a category', () => {
    const rent: RuleActionEntity = {
      op: 'set',
      field: 'category',
      value: 'rent',
    };
    expect(withActionValue([link], 'category', 'rent')).toEqual([link, rent]);
    expect(withActionValue([link, rent], 'category', 'fun')).toEqual([
      link,
      { ...rent, value: 'fun' },
    ]);
    expect(withActionValue([link, rent], 'category', '')).toEqual([link]);
  });
});
