import * as connection from '#platform/server/connection';
import { createApp } from '#server/app';
import * as db from '#server/db';
import { app as mainApp } from '#server/main-app';
import { mutator } from '#server/mutators';
import { undoable } from '#server/undo';
import type { RuleConditionEntity } from '#types/models';
import type { ForecastResult, ForecastSource } from '#types/models/forecast';

import {
  expandAccountGroupConditions,
  resolveForecastAccounts,
} from './forecast-accounts';
import type {
  AccountWithComputedBalance,
  DbAccountForRules,
} from './forecast-accounts';
import { buildFilterInfo, getTransactions } from './forecast-filters';
import {
  buildForecastDateContext,
  createEmptyForecastResult,
  projectForecastData,
} from './forecast-projection';
import {
  buildFutureScheduleOccurrences,
  FORECAST_UNASSIGNED_ACCOUNT_ID,
  getNormalizedSchedules,
  getPostedScheduleTransactions,
} from './forecast-schedules';
import { projectTrackingBudgetForecast } from './forecast-tracking-budget';
import * as gwForecast from './guapwise-forecast';
import * as gwOutlook from './guapwise-outlook';

export type ForecastRequestParams = {
  accountIds?: string[];
  conditions?: RuleConditionEntity[];
  conditionsOp?: 'and' | 'or';
  startDate?: string;
  endDate?: string;
  includeAccountlessSchedules?: boolean;
  source?: ForecastSource;
  /** GuapWise: count a scheduled payment that is late today. */
  includeLate?: boolean;
};

function createUnassignedForecastAccount(): AccountWithComputedBalance {
  return {
    id: FORECAST_UNASSIGNED_ACCOUNT_ID,
    name: '',
    closed: 0,
    offbudget: 0,
    balance_current: 0,
  };
}

function createUnassignedRuleAccountStub(): DbAccountForRules {
  return {
    id: FORECAST_UNASSIGNED_ACCOUNT_ID,
    name: '',
    offbudget: 0,
    closed: 0,
    tombstone: 0,
    sort_order: -1,
    bankName: '',
    bankId: '',
  } as DbAccountForRules;
}

export async function generateForecast({
  accountIds,
  conditions,
  conditionsOp,
  startDate,
  endDate,
  includeAccountlessSchedules,
  source = 'schedules',
  includeLate = false,
}: ForecastRequestParams): Promise<ForecastResult> {
  const includeUnassigned = includeAccountlessSchedules ?? false;
  const dateContext = buildForecastDateContext(startDate, endDate);

  if (source === 'tracking-budget') {
    const { value: budgetType = 'envelope' } =
      (await db.first<Pick<db.DbPreference, 'value'>>(
        `SELECT value FROM preferences WHERE id = ?`,
        ['budgetType'],
      )) ?? {};

    if (budgetType !== 'tracking') {
      throw new Error(
        'Tracking budget forecasts require a Tracking Budget file.',
      );
    }

    const accounts = await resolveForecastAccounts({
      accountIds: undefined,
      plainConditions: [],
      resolvedConditionsOp: 'and',
      canRestrictAccounts: false,
    });
    const { dataPoints, lowestBalance } = projectTrackingBudgetForecast({
      accounts,
      dateContext,
    });

    return {
      dataPoints,
      lowestBalance,
      forecastStartDate: dateContext.forecastStartDate,
      forecastEndDate: dateContext.forecastEndDate,
    };
  }

  const { filterInfo, plainConditions, resolvedConditionsOp } = buildFilterInfo(
    await expandAccountGroupConditions(conditions),
    conditionsOp,
  );
  let accounts = await resolveForecastAccounts({
    accountIds,
    plainConditions,
    resolvedConditionsOp,
    canRestrictAccounts: filterInfo.canRestrictAccounts,
  });

  if (accounts.length === 0) {
    return createEmptyForecastResult(
      dateContext.forecastStartDate,
      dateContext.forecastEndDate,
    );
  }

  if (
    includeUnassigned &&
    !accounts.some(account => account.id === FORECAST_UNASSIGNED_ACCOUNT_ID)
  ) {
    accounts = [...accounts, createUnassignedForecastAccount()];
  }

  const accountIdsToQuery = accounts.map(account => account.id);
  const accountsById = new Map(accounts.map(account => [account.id, account]));
  const [schedulesRaw, transactions, ruleAccounts] = await Promise.all([
    getNormalizedSchedules(),
    getTransactions(accountIdsToQuery, filterInfo),
    db.getAccounts(),
  ]);
  const schedules = includeUnassigned
    ? schedulesRaw
    : schedulesRaw.filter(
        schedule => schedule._account !== FORECAST_UNASSIGNED_ACCOUNT_ID,
      );

  const ruleAccountsById = new Map(
    ruleAccounts.map(account => [account.id, account]),
  );
  if (includeUnassigned) {
    ruleAccountsById.set(
      FORECAST_UNASSIGNED_ACCOUNT_ID,
      createUnassignedRuleAccountStub(),
    );
  }

  const futureOccurrences = await buildFutureScheduleOccurrences(
    schedules,
    dateContext.endDateObj,
    accountsById,
    ruleAccountsById,
    await getPostedScheduleTransactions(schedules),
    includeLate ? dateContext.firstForecastDate : null,
  );
  const { dataPoints, lowestBalance } = projectForecastData({
    accounts,
    transactions,
    futureOccurrences,
    filterInfo,
    dateContext,
  });

  return {
    dataPoints,
    lowestBalance,
    forecastStartDate: dateContext.forecastStartDate,
    forecastEndDate: dateContext.forecastEndDate,
  };
}

export type ForecastHandlers = {
  'forecast/generate': (params: {
    accountIds?: string[];
    conditions?: RuleConditionEntity[];
    conditionsOp?: 'and' | 'or';
    startDate?: string;
    endDate?: string;
    includeAccountlessSchedules?: boolean;
    source?: ForecastSource;
  }) => Promise<ForecastResult>;
  'guapwise/forecast-start': typeof gwForecast.startForecast;
  'guapwise/forecast-stop': typeof gwForecast.stopForecast;
  'guapwise/forecast-status': typeof gwForecast.getForecastStatus;
  'guapwise/forecast-add-inflow': typeof gwForecast.addInflow;
  'guapwise/forecast-update-inflow': typeof gwForecast.updateInflow;
  'guapwise/forecast-last-month': typeof gwForecast.getForecastLastMonth;
  'guapwise/forecast-list': typeof gwForecast.listSavedForecasts;
  'guapwise/forecast-update-saved': typeof gwForecast.updateSavedForecast;
  'guapwise/forecast-has-draft': typeof gwForecast.hasForecastDraft;
  'guapwise/forecast-discard-draft': typeof gwForecast.discardForecastDraft;
  'guapwise/outlook': (params: {
    months?: number;
    accountIds?: string[];
  }) => Promise<gwOutlook.Outlook>;
  'guapwise/income-suggestions': () => Promise<gwOutlook.IncomeSuggestions>;
};

export const app = createApp<ForecastHandlers>();

/** Registers and the sidebar reload after expected money changes. */
function refreshesRegisters<Args, Result>(
  fn: (args: Args) => Promise<Result>,
): (args: Args) => Promise<Result> {
  return async (args: Args) => {
    const result = await fn(args);
    connection.send('sync-event', {
      type: 'success',
      tables: ['transactions', 'accounts', 'payees'],
    });
    return result;
  };
}

app.method('forecast/generate', generateForecast);
app.method('guapwise/forecast-start', gwForecast.startForecast);
app.method('guapwise/forecast-stop', gwForecast.stopForecast);
app.method('guapwise/forecast-status', gwForecast.getForecastStatus);
app.method(
  'guapwise/forecast-add-inflow',
  mutator(undoable(refreshesRegisters(gwForecast.addInflow))),
);
app.method(
  'guapwise/forecast-update-inflow',
  mutator(undoable(refreshesRegisters(gwForecast.updateInflow))),
);
app.method('guapwise/forecast-last-month', gwForecast.getForecastLastMonth);
app.method('guapwise/forecast-list', gwForecast.listSavedForecasts);
app.method(
  'guapwise/forecast-update-saved',
  mutator(gwForecast.updateSavedForecast),
);
app.method('guapwise/forecast-has-draft', gwForecast.hasForecastDraft);
app.method('guapwise/forecast-discard-draft', gwForecast.discardForecastDraft);
app.method('guapwise/outlook', params =>
  gwOutlook.getOutlook(params, generateForecast),
);
app.method('guapwise/income-suggestions', () =>
  gwOutlook.getIncomeSuggestions(generateForecast),
);

// An open forecast keeps a copy of itself outside the budget after every
// change, so a crash can offer it back
mainApp.events.on('sync', event => {
  if (event.type === 'applied' && gwForecast.isForecastActive()) {
    void gwForecast.saveDraftSoon();
  }
});
