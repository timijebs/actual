import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import { getScheduledAmount } from '@actual-app/core/shared/schedules';
import {
  amountToInteger,
  currencyToAmount,
  integerToAmount,
} from '@actual-app/core/shared/util';
import type {
  RecurConfig,
  RecurPattern,
  RuleActionEntity,
  RuleConditionEntity,
  ScheduleEntity,
} from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import { useAccounts } from '#hooks/useAccounts';
import { usePayees } from '#hooks/usePayees';
import { aqlQuery } from '#queries/aqlQuery';

import { CategorySelect } from './CategorySelect';
import { EditorButton, Field, inputClass } from './TargetEditor';
import { gw } from './tokens';

type RepeatKey =
  | 'never'
  | 'weekly'
  | 'every-other-week'
  | 'twice-a-month'
  | 'every-4-weeks'
  | 'monthly'
  | 'every-other-month'
  | 'every-3-months'
  | 'every-4-months'
  | 'twice-a-year'
  | 'yearly'
  | 'every-other-year'
  | 'custom';

const PRESETS: Array<{
  key: Exclude<RepeatKey, 'never' | 'custom'>;
  frequency: RecurConfig['frequency'];
  interval: number;
}> = [
  { key: 'weekly', frequency: 'weekly', interval: 1 },
  { key: 'every-other-week', frequency: 'weekly', interval: 2 },
  { key: 'twice-a-month', frequency: 'monthly', interval: 1 },
  { key: 'every-4-weeks', frequency: 'weekly', interval: 4 },
  { key: 'monthly', frequency: 'monthly', interval: 1 },
  { key: 'every-other-month', frequency: 'monthly', interval: 2 },
  { key: 'every-3-months', frequency: 'monthly', interval: 3 },
  { key: 'every-4-months', frequency: 'monthly', interval: 4 },
  { key: 'twice-a-year', frequency: 'monthly', interval: 6 },
  { key: 'yearly', frequency: 'yearly', interval: 1 },
  { key: 'every-other-year', frequency: 'yearly', interval: 2 },
];

type LoadedSchedule = ScheduleEntity & {
  _payee: string | null;
  _account: string | null;
  _amount: number | { num1: number; num2: number };
  _amountOp: string;
  _date: string | RecurConfig;
  _conditions: RuleConditionEntity[];
};

type ScheduledTransactionModalProps = {
  id: string;
};

/**
 * A scheduled transaction, edited the YNAB way: the same fields as any
 * transaction, plus how often it repeats. Enter now and Skip sit beside
 * Save, and Delete removes it.
 */
export function ScheduledTransactionModal({
  id,
}: ScheduledTransactionModalProps) {
  const { t } = useTranslation();
  const { data: accounts = [] } = useAccounts();
  const { data: payees = [] } = usePayees();
  const [schedule, setSchedule] = useState<LoadedSchedule | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [account, setAccount] = useState('');
  const [date, setDate] = useState('');
  const [repeat, setRepeat] = useState<RepeatKey>('never');
  const [payeeName, setPayeeName] = useState('');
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
    if (trimmed) {
      const existing = payees.find(
        p => p.name.toLowerCase() === trimmed.toLowerCase(),
      );
      payeeId = existing
        ? existing.id
        : await send('payee-create', { name: trimmed });
    }

    const conditions: RuleConditionEntity[] = [
      { op: 'is', field: 'payee', value: payeeId ?? '' },
      { op: 'is', field: 'account', value: account },
      {
        op: 'isapprox',
        field: 'date',
        value: dateValueFor(repeat, date, schedule._date),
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
        resetNextDate: true,
      });
      // Category and memo live on the schedule's rule, as its actions.
      const rule = await send('rule-get', { id: schedule.rule });
      if (rule) {
        const kept = rule.actions.filter(
          action =>
            !(
              action.op === 'set' &&
              (action.field === 'category' || action.field === 'notes')
            ),
        );
        const added = [
          category && { op: 'set', field: 'category', value: category },
          memo.trim() && { op: 'set', field: 'notes', value: memo.trim() },
        ].filter(Boolean) as RuleActionEntity[];
        await send('rule-update', { ...rule, actions: [...kept, ...added] });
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

  return (
    <Modal
      name="guapwise-scheduled-transaction"
      containerProps={{ style: { width: 520, maxWidth: '94vw' } }}
    >
      {({ state }) => (
        <>
          <ModalHeader
            title={t('Scheduled transaction')}
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          {!schedule ? (
            <p style={{ color: gw.muted, margin: '8px 0 16px' }}>
              <Trans>Loading…</Trans>
            </p>
          ) : (
            <form
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                void onSave(() => state.close());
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
                    onChange={event =>
                      setRepeat(event.target.value as RepeatKey)
                    }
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
                <Field label={t('Outflow')}>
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
                <Field label={t('Inflow')}>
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
                <p style={{ margin: 0, color: gw.red, fontSize: 14 }}>
                  {error}
                </p>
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
                  onClick={() => void onDelete(() => state.close())}
                  className={linkClass(gw.red)}
                >
                  <Trans>Delete</Trans>
                </button>
                <button
                  type="button"
                  onClick={() => void onSkip(() => state.close())}
                  className={linkClass(gw.lilac)}
                >
                  <Trans>Skip next</Trans>
                </button>
                <button
                  type="button"
                  onClick={() => void onEnterNow(() => state.close())}
                  className={linkClass(gw.lilac)}
                >
                  <Trans>Enter now</Trans>
                </button>
                <span style={{ flex: 1 }} />
                <div style={{ display: 'flex', gap: 8, width: 200 }}>
                  <EditorButton onPress={() => state.close()}>
                    <Trans>Cancel</Trans>
                  </EditorButton>
                  <EditorButton isPrimary type="submit">
                    <Trans>Save</Trans>
                  </EditorButton>
                </div>
              </div>
            </form>
          )}
        </>
      )}
    </Modal>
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

function actionValue(actions: RuleActionEntity[], field: string) {
  const action = actions.find(
    a => a.op === 'set' && 'field' in a && a.field === field,
  );
  return action && 'value' in action && typeof action.value === 'string'
    ? action.value
    : '';
}

function repeatKeyFor(dateValue: string | RecurConfig): RepeatKey {
  if (typeof dateValue === 'string') return 'never';
  const interval = dateValue.interval ?? 1;
  const patterns = dateValue.patterns ?? [];
  if (
    dateValue.frequency === 'monthly' &&
    interval === 1 &&
    patterns.length === 2 &&
    patterns.every(p => p.type === 'day')
  ) {
    return 'twice-a-month';
  }
  if (patterns.length > 0) return 'custom';
  const preset = PRESETS.find(
    p =>
      p.key !== 'twice-a-month' &&
      p.frequency === dateValue.frequency &&
      p.interval === interval,
  );
  return preset?.key ?? 'custom';
}

function dateValueFor(
  repeat: RepeatKey,
  date: string,
  current: string | RecurConfig,
): string | RecurConfig {
  if (repeat === 'never') return date;
  const old = typeof current === 'string' ? null : current;
  if (repeat === 'custom' && old) return { ...old, start: date };
  const preset = PRESETS.find(p => p.key === repeat) ?? PRESETS[4];
  const day = Number(date.slice(8, 10));
  const patterns: RecurPattern[] =
    repeat === 'twice-a-month'
      ? [
          { type: 'day', value: day },
          { type: 'day', value: day <= 15 ? day + 15 : day - 15 },
        ]
      : [];
  return {
    frequency: preset.frequency,
    interval: preset.interval,
    patterns,
    skipWeekend: old?.skipWeekend ?? false,
    weekendSolveMode: old?.weekendSolveMode ?? 'after',
    endMode: old?.endMode ?? 'never',
    endOccurrences: old?.endOccurrences,
    endDate: old?.endDate ?? monthUtils.currentDay(),
    start: date,
  };
}
