import React from 'react';

import type { ScheduleEntity } from '@actual-app/core/types/models';
import { render, screen } from '@testing-library/react';

import { useCachedSchedules } from '#hooks/useCachedSchedules';
import { useQuery } from '#hooks/useQuery';
import { useSelectedItems } from '#hooks/useSelected';
import { useSheetValue } from '#hooks/useSheetValue';
import { createTestAppStore, TestProviders } from '#mocks';
import { mergeSyncedPrefs } from '#prefs/prefsSlice';

import { SelectedBalance } from './Balance';

vi.mock('#hooks/useSelected', () => ({
  useSelectedItems: vi.fn(),
}));

vi.mock('#hooks/useSheetValue', () => ({
  useSheetValue: vi.fn(),
}));

vi.mock('#hooks/useCachedSchedules', () => ({
  useCachedSchedules: vi.fn(),
}));

vi.mock('#hooks/useQuery', () => ({
  useQuery: vi.fn(() => ({ data: null, isLoading: false })),
}));

function mockSelectedSum(sum: number) {
  vi.mocked(useSheetValue).mockImplementation(binding =>
    typeof binding === 'object' && binding.name.endsWith('-sum') ? sum : null,
  );
}

function makeSchedule(
  id: string,
  amount: number,
  accountId: string,
): ScheduleEntity {
  return {
    id,
    rule: 'rule-1',
    next_date: '2026-03-24',
    completed: false,
    posts_transaction: false,
    tombstone: false,
    _payee: 'payee-1',
    _account: accountId,
    _amount: amount,
    _amountOp: 'is',
    _date: '2026-03-24',
    _conditions: [],
    _actions: [],
  } satisfies ScheduleEntity;
}

function mockedSchedules(schedules: ScheduleEntity[]) {
  return {
    isLoading: false,
    schedules,
    statuses: new Map(),
    statusLabels: new Map(),
  };
}

describe('SelectedBalance – normal transactions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useCachedSchedules).mockReturnValue(mockedSchedules([]));
  });

  test('shows balance for selected normal transactions', () => {
    mockSelectedSum(-5000);

    render(
      <TestProviders>
        <SelectedBalance selectedItems={new Set(['tx-123'])} />
      </TestProviders>,
    );

    expect(screen.getByText('Selected balance:')).toBeInTheDocument();
    expect(screen.getByText('-50.00')).toBeInTheDocument();
  });

  test('shows balance when balance is falsy', () => {
    mockSelectedSum(0);

    render(
      <TestProviders>
        <SelectedBalance selectedItems={new Set(['tx-123'])} />
      </TestProviders>,
    );

    expect(screen.getByText('Selected balance:')).toBeInTheDocument();
  });

  test('counts accounts in another currency in the currency of the budget', () => {
    const store = createTestAppStore();
    store.dispatch(
      mergeSyncedPrefs({
        defaultCurrencyCode: 'EUR',
        'guapwise-account-currency-naira': JSON.stringify({
          code: 'NGN',
          rate: 1600,
        }),
      }),
    );
    // 20.00 in euros, and 160,000.00 naira that counted as 100.00 euros.
    mockSelectedSum(2000 + 16000000);
    vi.mocked(useQuery).mockReturnValue({
      data: [{ account: 'naira', amount: 16000000, counted: 10000 }],
      isLoading: false,
    });

    render(
      <TestProviders store={store}>
        <SelectedBalance selectedItems={new Set(['tx-1', 'tx-2'])} />
      </TestProviders>,
    );

    expect(screen.getByText(/120\.00/)).toBeInTheDocument();
  });
});

describe('SelectedBalance – preview (scheduled) transactions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useSheetValue).mockReturnValue(null);
  });

  test('includes the schedule amount when a preview transaction is selected', () => {
    const scheduleId = 'schedule-abc';

    vi.mocked(useSelectedItems).mockReturnValue(
      new Set([`preview/${scheduleId}/2026-03-24`]),
    );
    vi.mocked(useCachedSchedules).mockReturnValue(
      mockedSchedules([makeSchedule(scheduleId, -5000, 'account-1')]),
    );

    render(
      <TestProviders>
        <SelectedBalance
          selectedItems={new Set([`preview/${scheduleId}/2026-03-24`])}
        />
      </TestProviders>,
    );

    expect(screen.getByText('Selected balance:')).toBeInTheDocument();
  });

  test('counts each selected occurrence of the same schedule independently', () => {
    const scheduleId = 'schedule-abc';
    const previewId1 = `preview/${scheduleId}/2026-03-24`;
    const previewId2 = `preview/${scheduleId}/2026-04-24`;
    const selectedItems = new Set([previewId1, previewId2]);

    vi.mocked(useSelectedItems).mockReturnValue(selectedItems);
    vi.mocked(useCachedSchedules).mockReturnValue(
      mockedSchedules([makeSchedule(scheduleId, -5000, 'account-1')]),
    );

    render(
      <TestProviders>
        <SelectedBalance selectedItems={selectedItems} />
      </TestProviders>,
    );

    expect(screen.getByText('-100.00')).toBeInTheDocument();
  });

  test('counts a bill in another currency in the currency of the budget', () => {
    const store = createTestAppStore();
    store.dispatch(
      mergeSyncedPrefs({
        defaultCurrencyCode: 'EUR',
        'guapwise-account-currency-naira': JSON.stringify({
          code: 'NGN',
          rate: 1600,
        }),
      }),
    );
    const selectedItems = new Set(['preview/schedule-abc/2026-03-24']);
    vi.mocked(useSelectedItems).mockReturnValue(selectedItems);
    vi.mocked(useCachedSchedules).mockReturnValue(
      mockedSchedules([makeSchedule('schedule-abc', -16000000, 'naira')]),
    );
    vi.mocked(useQuery).mockReturnValue({ data: [], isLoading: false });

    render(
      <TestProviders store={store}>
        <SelectedBalance selectedItems={selectedItems} />
      </TestProviders>,
    );

    expect(screen.getByText(/-.*100\.00/)).toBeInTheDocument();
  });
});
