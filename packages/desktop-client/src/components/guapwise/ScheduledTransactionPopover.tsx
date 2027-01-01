import { useEffect, useState } from 'react';
import type { FormEvent, RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import { q } from '@actual-app/core/shared/query';
import { getScheduledAmount } from '@actual-app/core/shared/schedules';
import {
  amountToInteger,
  currencyToAmount,
  integerToAmount,
} from '@actual-app/core/shared/util';
import type {
  RecurConfig,
  RuleConditionEntity,
  ScheduleEntity,
} from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { useAccounts } from '#hooks/useAccounts';
import { usePayees } from '#hooks/usePayees';
import { aqlQuery } from '#queries/aqlQuery';

import { BillPayments } from './BillPayments';
import { CategorySelect } from './CategorySelect';
import { GwPopover } from './GwPopover';
import {
  actionValue,
  changedDateValue,
  repeatKeyFor,
  withActionValue,
} from './scheduledPayment';
import type { RepeatKey } from './scheduledPayment';
import { EditorButton, Field, inputClass } from './TargetEditor';
import { gw } from './tokens';
import { useFx } from './useCurrency';

type LoadedSchedule = ScheduleEntity & {
  _payee: string | null;
  _account: string | null;
  _amount: number | { num1: number; num2: number };
  _amountOp: string;
  _date: string | RecurConfig;
  _conditions: RuleConditionEntity[];
};

type ScheduledTransactionPopoverProps = {
  id: string;
  /** The register row the pop-up opens under. */
  triggerRef: RefObject<HTMLElement | null>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
};

/**
 * A scheduled transaction, edited the YNAB way in a pop-up under its row:
 * the same fields as any transaction, plus how often it repeats. Enter now
 * and Skip sit beside Save, and Delete removes it.
 */
export function ScheduledTransactionPopover({
  id,
  triggerRef,
  isOpen,
  onOpenChange,
}: ScheduledTransactionPopoverProps) {
  return (
    <GwPopover
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement="bottom"
      width={500}
      style={{ padding: 16 }}
    >
      {isOpen && (
        <ScheduledTransactionEditor
          id={id}
          onClose={() => onOpenChange(false)}
        />
      )}
    </GwPopover>
  );
}

function ScheduledTransactionEditor({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { data: accounts = [] } = useAccounts();
  const { data: payees = [] } = usePayees();
  const [schedule, setSchedule] = useState<LoadedSchedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPicking, setIsPicking] = useState(false);

  const [account, setAccount] = useState('');
  const code = useFx().currencyOf(account)?.code;
  const [date, setDate] = useState('');
  const [repeat, setRepeat] = useState<RepeatKey>('never');
  const [payeeName, setPayeeName] = useState('');
  const shownPayee = payees.find(p => p.id === schedule?._payee)?.name ?? '';
  const [category, setCategory] = useState('');
  const [memo, setMemo] = useState('');
  const [outflow, setOutflow] = useState('');
  const [inflow, setInflow] = useState('');

  useEffect(() => {
    let isCurrent = true;
    void (async () => {
      const { data } = await aqlQuery(
        q('schedules').filter({ id }).select('*'),
      );
      const loaded = (data as LoadedSchedule[])[0];
      if (!loaded || !isCurrent) return;
      const rule = await send('rule-get', { id: loaded.rule });
      if (!isCurrent) return;
      const actions = rule?.actions ?? [];
      setSchedule(loaded);
      setAccount(loaded._account ?? '');
      setDate(loaded.next_date);
      setRepeat(repeatKeyFor(loaded._date));
      const amount = getScheduledAmount(loaded._amount);
      const value = integerToAmount(Math.abs(amount)).toFixed(2);
      setOutflow(amount < 0 ? value : '');
      setInflow(amount > 0 ? value : '');
      setCategory(actionValue(actions, 'category'));
      setMemo(actionValue(actions, 'notes'));
    })();
    return () => {
      isCurrent = false;
    };
  }, [id]);

  useEffect(() => {
    if (!schedule) return;
    const payee = payees.find(p => p.id === schedule._payee);
    setPayeeName(payee?.name ?? '');
  }, [schedule, payees]);

  const onSave = async (close: () => void) => {
    if (!schedule) return;
    setError(null);
    if (!date) {
      setError(t('Pick a date.'));
      return;
    }

    const typed = outflow ? -readAmount(outflow) : readAmount(inflow);
    const original = getScheduledAmount(schedule._amount);
    const isAmountChanged = typed !== original;

    let payeeId: string | null = null;
    const trimmed = payeeName.trim();
    if (trimmed === shownPayee.trim()) {
      // Another payee can have the same name as the account of a transfer
      payeeId = schedule._payee;
    } else if (trimmed) {
      const existing = payees.find(
        p => p.name.toLowerCase() === trimmed.toLowerCase(),
      );
      payeeId = existing
        ? existing.id
        : await send('payee-create', { name: trimmed });
    }

    const dateValue = changedDateValue({
      repeat,
      date,
      current: schedule._date,
      nextDate: schedule.next_date,
    });
    const oldDate = schedule._conditions.find(cond => cond.field === 'date');

    const conditions: RuleConditionEntity[] = [
      { op: 'is', field: 'payee', value: payeeId ?? '' },
      { op: 'is', field: 'account', value: account },
      dateValue == null && oldDate
        ? oldDate
        : {
            op: 'isapprox',
            field: 'date',
            value: dateValue ?? schedule._date,
          },
      isAmountChanged
        ? {
            op: schedule._amountOp === 'is' ? 'is' : 'isapprox',
            field: 'amount',
            value: typed,
          }
        : {
            op: schedule._amountOp,
            field: 'amount',
            value: schedule._amount,
          },
    ] as RuleConditionEntity[];

    try {
      await send('schedule/update', {
        schedule: { id: schedule.id },
        conditions,
        // Otherwise a late bill would move to its next date unpaid
        resetNextDate: dateValue != null,
      });
      // Category and memo live on the schedule's rule, as its actions.
      const rule = await send('rule-get', { id: schedule.rule });
      if (rule) {
        const actions = withActionValue(
          withActionValue(rule.actions, 'category', category),
          'notes',
          memo.trim(),
        );
        await send('rule-update', { ...rule, actions });
      }
      close();
    } catch {
      setError(t('Something went wrong while saving. Please try again.'));
    }
  };

  const onEnterNow = async (close: () => void) => {
    await send('schedule/post-transaction', { id, today: true });
    close();
  };

  const onSkip = async (close: () => void) => {
    await send('schedule/skip-next-date', { id });
    close();
  };

  const onDelete = async (close: () => void) => {
    await send('schedule/delete', { id });
    close();
  };

  const hasCustomRepeat = repeat === 'custom';

  if (isPicking) {
    return <BillPayments billId={id} onDone={onClose} />;
  }

  return (
    <div>
      <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700 }}>
        <Trans>Scheduled transaction</Trans>
      </h3>
      {!schedule ? (
        <p style={{ color: gw.muted, margin: '8px 0 16px' }}>
          <Trans>Loading…</Trans>
        </p>
      ) : (
        <form
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void onSave(onClose);
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <div style={rowStyle}>
            <Field label={t('Date')}>
              <input
                type="date"
                value={date}
                onChange={event => setDate(event.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('Repeat')}>
              <select
                value={repeat}
                onChange={event => setRepeat(event.target.value as RepeatKey)}
                className={inputClass}
              >
                <option value="never">
                  <Trans>Never</Trans>
                </option>
                <option value="weekly">
                  <Trans>Every week</Trans>
                </option>
                <option value="every-other-week">
                  <Trans>Every other week</Trans>
                </option>
                <option value="twice-a-month">
                  <Trans>Twice a month</Trans>
                </option>
                <option value="every-4-weeks">
                  <Trans>Every 4 weeks</Trans>
                </option>
                <option value="monthly">
                  <Trans>Every month</Trans>
                </option>
                <option value="every-other-month">
                  <Trans>Every other month</Trans>
                </option>
                <option value="every-3-months">
                  <Trans>Every 3 months</Trans>
                </option>
                <option value="every-4-months">
                  <Trans>Every 4 months</Trans>
                </option>
                <option value="twice-a-year">
                  <Trans>Twice a year</Trans>
                </option>
                <option value="yearly">
                  <Trans>Every year</Trans>
                </option>
                <option value="every-other-year">
                  <Trans>Every other year</Trans>
                </option>
                {hasCustomRepeat && (
                  <option value="custom">
                    <Trans>As it is now</Trans>
                  </option>
                )}
              </select>
            </Field>
          </div>
          <div style={rowStyle}>
            <Field label={t('Account')}>
              <select
                value={account}
                onChange={event => setAccount(event.target.value)}
                className={inputClass}
              >
                {accounts
                  .filter(a => !a.closed || a.id === account)
                  .map(a => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label={t('Payee')}>
              <input
                list="gw-scheduled-payees"
                value={payeeName}
                onChange={event => setPayeeName(event.target.value)}
                className={inputClass}
              />
              <datalist id="gw-scheduled-payees">
                {payees
                  .filter(p => !p.transfer_acct)
                  .map(p => (
                    <option key={p.id} value={p.name} />
                  ))}
              </datalist>
            </Field>
          </div>
          <Field label={t('Category')}>
            <CategorySelect value={category} onChange={setCategory} />
          </Field>
          <Field label={t('Memo')}>
            <input
              value={memo}
              onChange={event => setMemo(event.target.value)}
              className={inputClass}
            />
          </Field>
          <div style={rowStyle}>
            <Field
              label={
                code
                  ? t('Outflow in {{currency}}', { currency: code })
                  : t('Outflow')
              }
            >
              <input
                inputMode="decimal"
                value={outflow}
                onChange={event => {
                  setOutflow(event.target.value);
                  if (event.target.value) setInflow('');
                }}
                className={inputClass}
                style={{ textAlign: 'right' }}
              />
            </Field>
            <Field
              label={
                code
                  ? t('Inflow in {{currency}}', { currency: code })
                  : t('Inflow')
              }
            >
              <input
                inputMode="decimal"
                value={inflow}
                onChange={event => {
                  setInflow(event.target.value);
                  if (event.target.value) setOutflow('');
                }}
                className={inputClass}
                style={{ textAlign: 'right' }}
              />
            </Field>
          </div>
          {error && (
            <p style={{ margin: 0, color: gw.red, fontSize: 14 }}>{error}</p>
          )}
          <div
            style={{
              display: 'flex',
              gap: 8,
              alignItems: 'center',
              marginTop: 4,
            }}
          >
            <button
              type="button"
              onClick={() => setIsPicking(true)}
              className={linkClass(gw.lilac)}
            >
              <Trans>Already paid</Trans>
            </button>
            <button
              type="button"
              onClick={() => void onEnterNow(onClose)}
              className={linkClass(gw.lilac)}
            >
              <Trans>Enter now</Trans>
            </button>
            <button
              type="button"
              onClick={() => void onSkip(onClose)}
              className={linkClass(gw.lilac)}
            >
              <Trans>Skip next</Trans>
            </button>
            <span style={{ flex: 1 }} />
            <button
              type="button"
              onClick={() => void onDelete(onClose)}
              className={linkClass(gw.red)}
            >
              <Trans>Delete</Trans>
            </button>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <div style={{ display: 'flex', gap: 8, width: 200 }}>
              <EditorButton onPress={onClose}>
                <Trans>Cancel</Trans>
              </EditorButton>
              <EditorButton isPrimary type="submit">
                <Trans>Save</Trans>
              </EditorButton>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}

const rowStyle = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: 12,
} as const;

function linkClass(color: string) {
  return css({
    padding: '6px 4px',
    border: 0,
    background: 'transparent',
    color,
    font: 'inherit',
    fontSize: 14,
    fontWeight: 600,
    cursor: 'pointer',
    '&:hover': { textDecoration: 'underline' },
  });
}

function readAmount(text: string) {
  const amount = currencyToAmount(text.trim());
  return amount == null ? 0 : amountToInteger(Math.abs(amount));
}
