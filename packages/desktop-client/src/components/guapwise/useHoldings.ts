import { useEffect, useEffectEvent } from 'react';

import { send } from '@actual-app/core/platform/client/connection';
import { ACCOUNT_CURRENCY_PREF } from '@actual-app/core/shared/guapwise-currency';
import {
  dayChange,
  HIDE_MARKET_PREF,
  HOLDINGS_PREF,
  isTracked,
  lastChecked,
  liveSymbols,
  PRICES_PREF,
  readHoldings,
  readPrices,
  serializeHoldings,
  STALE_MS,
  valueHoldings,
} from '@actual-app/core/shared/guapwise-holdings';
import type {
  Holdings,
  SavedPrices,
  Valuation,
} from '@actual-app/core/shared/guapwise-holdings';
import type { AccountEntity } from '@actual-app/core/types/models';

import { sync } from '#app/appSlice';
import { useOwnServerStatus } from '#hooks/useOwnServerStatus';
import { useSheetValue } from '#hooks/useSheetValue';
import { useDispatch, useSelector } from '#redux';
import { accountBalance } from '#spreadsheet/bindings';

import { accountTypeOf } from './accountTypes';
import { useFx } from './useCurrency';
import { useNow } from './useNow';

type SyncedPrefs = Record<string, string | undefined>;

export type AccountHoldings = {
  holdings: Holdings;
  prices: SavedPrices;
  /** The account's currency code ('' when the budget has none). */
  currency: string;
  valuation: Valuation;
  /** When the live prices were last checked (epoch ms). */
  checked: number | null;
  /** Newest time an exchange gave one of the live prices (epoch ms). */
  pricedAt: number | null;
  save: (holdings: Holdings) => Promise<void>;
};

/** What an account holds and what that is worth right now. */
export function useHoldings(accountId: string): AccountHoldings {
  const saved = useSelector(
    state => state.prefs.synced[`guapwise-holdings-${accountId}`],
  );
  const savedPrices = useSelector(state => state.prefs.synced[PRICES_PREF]);
  const fx = useFx();
  const holdings = readHoldings(saved);
  const prices = readPrices(savedPrices);
  const own = fx.currencyOf(accountId);
  const currency = own?.code ?? fx.base;
  const valuation = valueHoldings(holdings, prices, currency, code =>
    own?.code === code ? fx.rateOn(accountId) : fx.codeRateOn(code),
  );
  const times = liveSymbols([holdings]).flatMap(symbol =>
    prices[symbol] ? [prices[symbol].time] : [],
  );
  return {
    holdings,
    prices,
    currency,
    valuation,
    checked: lastChecked(holdings, prices),
    pricedAt: times.length > 0 ? Math.max(...times) : null,
    // The balance follows on its own: the keeper below sees the change.
    save: async next => {
      await send('guapwise/holdings-save', {
        accountId,
        value: serializeHoldings(next),
      });
    },
  };
}

/**
 * What the last trading day did to an account; null without live prices, and
 * once they are too old to say anything about today.
 */
export function useDayChange({
  holdings,
  prices,
  valuation,
  checked,
}: AccountHoldings) {
  const now = useNow().getTime();
  return checked == null || now - checked >= STALE_MS
    ? null
    : dayChange(holdings, prices, valuation);
}

/** Whether an account offers Holdings: tracking accounts that are assets. */
export function useCanHaveHoldings(account: AccountEntity): boolean {
  const balance =
    useSheetValue<'account', 'balance'>(accountBalance(account.id)) ?? 0;
  const savedType = useSelector(
    state => state.prefs.synced[`guapwise-account-type-${account.id}`],
  );
  const saved = useSelector(
    state => state.prefs.synced[`guapwise-holdings-${account.id}`],
  );
  if (!account.offbudget || account.closed) return false;
  return (
    accountTypeOf(account, savedType, balance) === 'asset' ||
    isTracked(readHoldings(saved))
  );
}

/** Accounts whose register hides its Market change rows. */
export function useHiddenMarketAccounts(): Set<string> {
  // A string, so rows aren't worked out again on every other setting.
  const ids = useSelector(state =>
    Object.entries(state.prefs.synced as SyncedPrefs)
      .filter(([key, value]) => {
        return key.startsWith(HIDE_MARKET_PREF) && value === 'true';
      })
      .map(([key]) => key.slice(HIDE_MARKET_PREF.length))
      .join(','),
  );
  return new Set(ids ? ids.split(',') : []);
}

const MINUTE_MS = 60 * 1000;
/** While the app stays open: the same rhythm as bank sync. */
const REFRESH_MS = 15 * MINUTE_MS;
/** On open and on coming back, prices this fresh are good enough. */
const RETURN_MIN_AGE_MS = 5 * MINUTE_MS;

/**
 * Keeps investment accounts at today's prices: on open, on coming back to
 * the app, every 15 minutes while it's open, and as soon as holdings or an
 * account's currency change (undo included). Mounted once.
 */
export function useMarketKeeper() {
  const dispatch = useDispatch();
  const isOnline = useOwnServerStatus() === 'online';
  const synced = useSelector(state => state.prefs.synced) as SyncedPrefs;
  // An emptied setting stays in, so removing the last holding (or undoing
  // the first one) takes that day's Market change back out.
  const key = Object.entries(synced)
    .filter(([name]) => name.startsWith(HOLDINGS_PREF))
    .map(([name, value]) => {
      const accountId = name.slice(HOLDINGS_PREF.length);
      const currency = synced[`${ACCOUNT_CURRENCY_PREF}${accountId}`] ?? '';
      return `${accountId}=${value ?? ''}|${currency}`;
    })
    .sort()
    .concat(synced.defaultCurrencyCode ?? '')
    .join(';');
  const hasHoldings = Object.keys(synced).some(name =>
    name.startsWith(HOLDINGS_PREF),
  );

  const refresh = useEffectEvent(async (minAgeMs: number) => {
    try {
      // Another device may have just written today's change: bring it in
      // first, so this one edits it instead of working from old amounts.
      if (isOnline) await dispatch(sync()).unwrap();
    } catch {
      // Working offline: the prices already saved still apply.
    }
    await send('guapwise/market-refresh', { minAgeMs });
  });

  useEffect(() => {
    if (hasHoldings) void refresh(RETURN_MIN_AGE_MS);
  }, [hasHoldings, key, isOnline]);

  useEffect(() => {
    if (!hasHoldings) return;
    const timer = setInterval(() => void refresh(REFRESH_MS / 2), REFRESH_MS);
    function onVisible() {
      if (document.visibilityState === 'visible') {
        void refresh(RETURN_MIN_AGE_MS);
      }
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [hasHoldings]);
}
