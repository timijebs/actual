import { useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Popover } from '@actual-app/components/popover';
import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { useSheetValue } from '#hooks/useSheetValue';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { accountBalance } from '#spreadsheet/bindings';

import { payoff, readLoanSettings } from './loanPlan';
import type { LoanSettings } from './loanPlan';
import { Divider, Line } from './SideCards';
import { Field, inputClass } from './TargetEditor';
import { gw } from './tokens';

/**
 * YNAB's Loan Planner: for an account that is owed (a negative balance),
 * see when it will be paid off, and what paying a little extra each month
 * saves in time and interest. Settings are kept per account.
 */
export function LoanPlannerButton({ account }: { account: AccountEntity }) {
  const balance =
    useSheetValue<'account', 'balance'>(accountBalance(account.id)) ?? 0;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  // Only loans and other debts: something is owed on the account.
  if (balance >= 0) return null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen(true)}
        className={css({
          minHeight: 32,
          padding: '0 12px',
          borderRadius: 8,
          border: `1px solid ${gw.line}`,
          background: gw.surfaceRaised,
          color: gw.lilac,
          font: 'inherit',
          fontSize: 13,
          fontWeight: 500,
          cursor: 'pointer',
          '&:hover': { background: gw.tile, color: gw.text },
        })}
      >
        <Trans>Loan planner</Trans>
      </button>
      <Popover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="bottom start"
        style={{
          padding: 16,
          width: 360,
          background: gw.surface,
          border: `1px solid ${gw.line}`,
          borderRadius: 14,
          color: gw.text,
        }}
      >
        {isOpen && <LoanPlanner accountId={account.id} owed={-balance} />}
      </Popover>
    </>
  );
}

function LoanPlanner({ accountId, owed }: { accountId: string; owed: number }) {
  const { t } = useTranslation();
  const format = useFormat();
  const [savedValue, setSavedValue] = useSyncedPref(
    `guapwise-loan-${accountId}`,
  );
  const saved = readLoanSettings(savedValue);
  const [rateText, setRateText] = useState(String(saved.rate || ''));
  const [paymentText, setPaymentText] = useState(
    saved.payment ? format.forEdit(saved.payment) : '',
  );
  const [extraText, setExtraText] = useState(
    saved.extra ? format.forEdit(saved.extra) : '',
  );

  const settings: LoanSettings = {
    rate: Number(rateText.replace(',', '.')) || 0,
    payment: format.fromEdit(paymentText, 0) ?? 0,
    extra: format.fromEdit(extraText, 0) ?? 0,
  };
  const save = (next: LoanSettings) => setSavedValue(JSON.stringify(next));

  const base = payoff(owed, settings.rate, settings.payment);
  const faster = payoff(owed, settings.rate, settings.payment + settings.extra);
  const payoffDate = (months: number | null) =>
    months == null
      ? t('Never at this payment')
      : monthUtils.format(
          monthUtils.addMonths(monthUtils.currentMonth(), months),
          'MMMM yyyy',
        );
  const duration = (months: number) =>
    months >= 12
      ? t('{{years}} yr {{months}} mo', {
          years: Math.floor(months / 12),
          months: months % 12,
        })
      : t('{{months}} mo', { months });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
        <Trans>Loan planner</Trans>
      </h3>
      <Line label={t('Still owed')} value={format(owed, 'financial')} />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 10,
        }}
      >
        <Field label={t('Interest rate (% a year)')}>
          <input
            inputMode="decimal"
            value={rateText}
            placeholder="0"
            onChange={event => setRateText(event.target.value)}
            onBlur={() => save(settings)}
            className={inputClass}
          />
        </Field>
        <Field label={t('Monthly payment')}>
          <input
            inputMode="decimal"
            value={paymentText}
            placeholder="0.00"
            onChange={event => setPaymentText(event.target.value)}
            onBlur={() => save(settings)}
            className={inputClass}
          />
        </Field>
      </div>
      <Field label={t('Extra each month')}>
        <input
          inputMode="decimal"
          value={extraText}
          placeholder="0.00"
          onChange={event => setExtraText(event.target.value)}
          onBlur={() => save(settings)}
          className={inputClass}
        />
      </Field>

      {settings.payment > 0 ? (
        <>
          <Divider />
          <Line label={t('Paid off')} value={payoffDate(base.months)} />
          {base.months != null && settings.rate > 0 && (
            <Line
              label={t('Interest paid')}
              value={format(base.interest, 'financial')}
            />
          )}
          {settings.extra > 0 && faster.months != null && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                padding: 12,
                borderRadius: 10,
                background: gw.tile,
              }}
            >
              <Line
                label={t('With the extra, paid off')}
                value={payoffDate(faster.months)}
                isBold
              />
              {base.months != null && base.months > faster.months && (
                <span style={{ fontSize: 13, color: gw.green }}>
                  <PrivacyFilter>
                    {settings.rate > 0
                      ? t('{{time}} sooner, saving {{amount}} in interest', {
                          time: duration(base.months - faster.months),
                          amount: format(
                            base.interest - faster.interest,
                            'financial',
                          ),
                        })
                      : t('{{time}} sooner', {
                          time: duration(base.months - faster.months),
                        })}
                  </PrivacyFilter>
                </span>
              )}
            </div>
          )}
        </>
      ) : (
        <span style={{ fontSize: 13, color: gw.muted }}>
          <Trans>Enter your monthly payment to see when it's paid off.</Trans>
        </span>
      )}
    </div>
  );
}
