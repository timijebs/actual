import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import { serializeTargets } from '@actual-app/core/shared/guapwise-targets';
import * as monthUtils from '@actual-app/core/shared/months';

import { useFormat } from '#hooks/useFormat';
import { saveSyncedPrefs } from '#prefs/prefsSlice';
import { useDispatch } from '#redux';

import { emptyLoanSettings } from './loanPlan';
import { gw } from './tokens';

/** What a new loan asks for, as typed. */
export type LoanSetupDraft = {
  rate: string;
  payment: string;
  /** "2027-10", or '' when repayments run already. */
  startMonth: string;
  addCategory: boolean;
};

export const emptyLoanDraft: LoanSetupDraft = {
  rate: '',
  payment: '',
  startMonth: '',
  addCategory: true,
};

const MONTH = /^\d{4}-\d{2}$/;
/** The category group new loan payment categories go in. */
const GROUP_NAME = 'Loan payments';

/**
 * The extra questions for a new loan, like YNAB's loan setup: interest,
 * the monthly payment, when repayments start, and a category to budget
 * the payments in.
 */
export function LoanSetupFields({
  draft,
  onChange,
}: {
  draft: LoanSetupDraft;
  onChange: (draft: LoanSetupDraft) => void;
}) {
  const { t } = useTranslation();
  const update = (next: Partial<LoanSetupDraft>) =>
    onChange({ ...draft, ...next });
  const field = (label: string, input: ReactNode) => (
    <label
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        fontSize: 13,
        color: gw.muted,
      }}
    >
      <span style={{ width: 'min(150px, 45%)', flexShrink: 0 }}>{label}</span>
      {input}
    </label>
  );
  const inputStyle = {
    flex: 1,
    minWidth: 0,
    height: 32,
    padding: '0 8px',
    borderRadius: 10,
    border: `1px solid ${gw.line}`,
    background: gw.surfaceRaised,
    color: gw.text,
    font: 'inherit',
    colorScheme: 'dark',
  } as const;

  return (
    <div
      role="group"
      aria-label={t('Loan details')}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        margin: '6px 0 12px',
        padding: 12,
        borderRadius: 10,
        background: gw.surfaceRaised,
      }}
    >
      {field(
        t('Interest rate (% a year)'),
        <input
          name="loan-rate"
          inputMode="decimal"
          placeholder="0"
          value={draft.rate}
          onChange={event => update({ rate: event.target.value })}
          style={inputStyle}
        />,
      )}
      {field(
        t('Monthly payment'),
        <input
          name="loan-payment"
          inputMode="decimal"
          placeholder="0.00"
          value={draft.payment}
          onChange={event => update({ payment: event.target.value })}
          style={inputStyle}
        />,
      )}
      {field(
        t('Repayments start'),
        <input
          name="loan-start"
          type="month"
          value={draft.startMonth}
          onChange={event => update({ startMonth: event.target.value })}
          style={inputStyle}
        />,
      )}
      <span style={{ fontSize: 12, color: gw.muted }}>
        <Trans>Leave the start empty when repayments already run.</Trans>
      </span>
      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          fontSize: 13,
          color: gw.text,
          accentColor: gw.gold,
        }}
      >
        <input
          type="checkbox"
          checked={draft.addCategory}
          onChange={event => update({ addCategory: event.target.checked })}
        />
        <Trans>
          Add a category for the payments, with the monthly payment as its
          target
        </Trans>
      </label>
    </div>
  );
}

/**
 * Saves a new loan's details, and adds its payment category when asked.
 * The category goes in the "Loan payments" group, made when missing.
 */
export function useFinishLoanSetup() {
  const dispatch = useDispatch();
  const format = useFormat();
  return async (accountId: string, name: string, draft: LoanSetupDraft) => {
    const payment = format.fromEdit(draft.payment, 0) ?? 0;
    const startMonth = MONTH.test(draft.startMonth) ? draft.startMonth : null;
    const settings = {
      ...emptyLoanSettings,
      rate: Number(draft.rate.replace(',', '.')) || 0,
      payment,
      startMonth,
    };
    const prefs: Record<string, string> = {
      [`guapwise-loan-${accountId}`]: JSON.stringify(settings),
    };

    if (draft.addCategory && payment > 0) {
      const categoryId = await paymentCategory(name);
      if (categoryId) {
        prefs[`guapwise-target-${categoryId}`] = serializeTargets([
          {
            cadence: 'monthly',
            amount: payment,
            mode: 'set-aside',
            day: null,
            from:
              startMonth && startMonth > monthUtils.currentMonth()
                ? startMonth
                : null,
          },
        ]);
      }
    }
    await dispatch(saveSyncedPrefs({ prefs }));
  };
}

/** The loan's payment category, in "Loan payments"; reused if it exists. */
async function paymentCategory(name: string): Promise<string | null> {
  try {
    const { grouped } = await send('get-categories');
    const existing = grouped.find(
      group => !group.is_income && group.name === GROUP_NAME,
    );
    const same = existing?.categories?.find(category => category.name === name);
    if (same) return same.id;
    const groupId =
      existing?.id ??
      (await send('category-group-create', { name: GROUP_NAME }));
    return await send('category-create', {
      name,
      groupId,
      isIncome: false,
    });
  } catch (error) {
    // A category of that name elsewhere: the loan is still saved.
    console.error('Could not add the loan payment category', error);
    return null;
  }
}
