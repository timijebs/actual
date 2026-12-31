import type { ScheduleStatuses } from '@actual-app/core/shared/schedules';
import type { ScheduleEntity } from '@actual-app/core/types/models';

import { occurrencesIn } from './useUpcoming';

// In tests today is 2017-01-01
const rent = {
  id: 'rent',
  next_date: '2017-01-01',
  _conditions: [
    {
      op: 'isapprox',
      field: 'date',
      value: { start: '2016-11-01', frequency: 'monthly', patterns: [] },
    },
  ],
} as unknown as ScheduleEntity;

const datesIn = (month: string, status: 'due' | 'paid') =>
  occurrencesIn(
    [rent],
    month,
    new Map([['rent', status]]) as ScheduleStatuses,
  ).map(({ date }) => date);

describe('bills still to come in a month', () => {
  it('leaves out a bill that is paid today', () => {
    expect(datesIn('2017-01', 'due')).toEqual(['2017-01-01']);
    expect(datesIn('2017-01', 'paid')).toEqual([]);
    expect(datesIn('2017-02', 'paid')).toEqual(['2017-02-01']);
  });
});
