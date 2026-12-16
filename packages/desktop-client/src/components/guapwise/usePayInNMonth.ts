import { useEffect, useState } from 'react';

import { listen, send } from '@actual-app/core/platform/client/connection';
import type { PayInNMonth } from '@actual-app/core/shared/guapwise-pay-in-n';
import * as monthUtils from '@actual-app/core/shared/months';
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

/** Pay in N depends on payments, plans (prefs) and their schedules. */
const PAY_IN_N_TABLES = ['transactions', 'schedules', 'preferences', 'prefs'];

const QUERY_KEY = 'guapwise-pay-in-n-month';

// Every Budget row reads this, so one listener serves them all.
let subscribers = 0;
let stopListening: (() => void) | null = null;

function useRefreshOnChange() {
  const queryClient = useQueryClient();
  useEffect(() => {
    subscribers += 1;
    if (subscribers === 1) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const stop = listen('sync-event', event => {
        if (
          (event.type === 'success' || event.type === 'applied') &&
          event.tables.some(table => PAY_IN_N_TABLES.includes(table))
        ) {
          // Changes often come in bursts
          clearTimeout(timer);
          timer = setTimeout(
            () => void queryClient.invalidateQueries({ queryKey: [QUERY_KEY] }),
            150,
          );
        }
      });
      stopListening = () => {
        clearTimeout(timer);
        stop();
      };
    }
    return () => {
      subscribers -= 1;
      if (subscribers === 0) {
        stopListening?.();
        stopListening = null;
      }
    };
  }, [queryClient]);
}

export type PayInNPlanInfo = {
  shop: string;
  provider: string;
  count: number;
  dates: string[];
  payLaterAccount: string;
  bankAccount: string;
};

export type PayInNMonthData = {
  byCategory: Map<string, PayInNMonth>;
  /** Every plan by its schedule id: the Budget counts these from the plans. */
  plans: Map<string, PayInNPlanInfo>;
  planIds: Set<string>;
};

const EMPTY: PayInNMonthData = {
  byCategory: new Map(),
  plans: new Map(),
  planIds: new Set(),
};

/**
 * Each category's Pay in N instalments in `month`: paid in it, or due in it
 * and still to pay. They count like scheduled bills on the Budget.
 */
export function usePayInNMonth(month: string): PayInNMonthData {
  useRefreshOnChange();
  const { data } = useQuery({
    queryKey: [QUERY_KEY, month],
    queryFn: async (): Promise<PayInNMonthData> => {
      const result = await send('guapwise/pay-in-n-month', { month });
      const plans = new Map(Object.entries(result.plans));
      return {
        byCategory: new Map(Object.entries(result.byCategory)),
        plans,
        planIds: new Set(plans.keys()),
      };
    },
    placeholderData: keepPreviousData,
  });
  return data ?? EMPTY;
}

/** "Klarna · Headphones 2/4": a Pay in N instalment, for a register row. */
export function payInNRowNote(
  plan: Pick<PayInNPlanInfo, 'provider' | 'shop' | 'count' | 'dates'>,
  date: string,
) {
  const index = plan.dates.indexOf(date);
  const n = index >= 0 ? ` ${index + 1}/${plan.count}` : '';
  return `${plan.provider} · ${plan.shop}${n}`;
}

/** Every Pay in N plan (finished ones too), by its schedule id. */
export function usePayInNPlans() {
  const [month] = useState(() => monthUtils.currentMonth());
  return usePayInNMonth(month).plans;
}
