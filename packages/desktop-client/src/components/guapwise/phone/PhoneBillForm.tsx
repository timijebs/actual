import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import { UPCOMING_LENGTH_PRESET_OPTIONS } from '@actual-app/core/shared/schedules';
import type {
  RecurConfig,
  ScheduleEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';

import {
  changedDateValue,
  repeatKeyFor,
} from '#components/guapwise/scheduledPayment';
import type { RepeatKey } from '#components/guapwise/scheduledPayment';
import { gw } from '#components/guapwise/tokens';
import { useEditFormat, useFx } from '#components/guapwise/useCurrency';
import { CustomUpcomingLength } from '#components/schedules/CustomUpcomingLength';
import type {
  ScheduleEditFormDispatch,
  ScheduleFormFields,
} from '#components/schedules/ScheduleEditForm';
import { RecurringSchedulePicker } from '#components/select/RecurringSchedulePicker';
import { normalizeAmountRange } from '#components/util/betweenRange';
import { useAccounts } from '#hooks/useAccounts';
import { useFormat } from '#hooks/useFormat';
import { useLocale } from '#hooks/useLocale';
import { usePayeesById } from '#hooks/usePayees';
import type { Actions } from '#hooks/useSelected';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import { DateRow, FieldRow, SelectRow, SwitchRow, TextRow } from './FormRows';
import { PaymentPicks } from './PaymentPicks';
import { phoneFieldsClass } from './phoneFields';
import {
  LinkRow,
  PAGE_SIDE,
  PhoneCard,
  SectionLabel,
  Segments,
  WideButton,
} from './ui';

type AmountOp = 'is' | 'isapprox' | 'isbetween';

type PhoneBillFormProps = {
  fields: ScheduleFormFields;
  dispatch: (action: ScheduleEditFormDispatch) => void;
  upcomingDates: null | string[];
  schedule: Partial<ScheduleEntity>;
  adding: boolean;
  isCustom: boolean;
  onEditRule: (ruleId: string) => void;
  transactions: TransactionEntity[];
  transactionsMode: 'matched' | 'linked';
  selected: { items: Set<string>; dispatch: (action: Actions) => void };
  onSwitchTransactions: (mode: 'linked' | 'matched') => void;
  onLinkTransactions: (ids: string[], scheduleId?: string) => Promise<void>;
  onUnlinkTransactions: (ids: string[]) => Promise<void>;
};

/**
 * A bill, or anything else that comes back, on a phone: the amount first, as
 * in the Add sheet, then who, from where and how often.
 */
export function PhoneBillForm({
  fields,
  dispatch,
  upcomingDates,
  schedule,
  adding,
  isCustom,
  onEditRule,
  transactions,
  transactionsMode,
  selected,
  onSwitchTransactions,
  onLinkTransactions,
  onUnlinkTransactions,
}: PhoneBillFormProps) {
  const { t } = useTranslation();
  const reduxDispatch = useDispatch();
  const { data: accounts = [] } = useAccounts();
  const { data: payees = {} } = usePayeesById();
  const [isIncome, setIsIncome] = useState(
    () => normalizeAmountRange(fields.amount).num1 > 0,
  );
  const amountOp = (fields.amountOp ?? 'isapprox') as AmountOp;
  const range = normalizeAmountRange(fields.amount);
  const currencyCode = useFx().currencyOf(fields.account)?.code;
  const signed = (amount: number, isIn = isIncome) =>
    isIn ? Math.abs(amount) : -Math.abs(amount);

  function setAmount(num1: number, num2: number, isIn = isIncome) {
    dispatch({
      type: 'set-field',
      field: 'amount',
      value:
        amountOp === 'isbetween'
          ? { num1: signed(num1, isIn), num2: signed(num2, isIn) }
          : signed(num1, isIn),
    });
  }

  const pick = (field: 'payee' | 'account') =>
    reduxDispatch(
      pushModal({
        modal:
          field === 'payee'
            ? {
                name: 'payee-autocomplete',
                options: {
                  onSelect: id =>
                    id && dispatch({ type: 'set-field', field, value: id }),
                },
              }
            : {
                name: 'account-autocomplete',
                options: {
                  includeClosedAccounts: false,
                  onSelect: id =>
                    dispatch({ type: 'set-field', field, value: id }),
                },
              },
      }),
    );

  const ticked = [...selected.items];

  return (
    <div
      style={{
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        padding: `4px ${PAGE_SIDE}px 24px`,
        color: gw.text,
        fontFamily: gw.font,
      }}
    >
      <div style={{ display: 'flex' }}>
        <Segments
          label={t('Money out or in')}
          options={[
            ['out', t('Money out')],
            ['in', t('Money in')],
          ]}
          value={isIncome ? 'in' : 'out'}
          onChange={side => {
            setIsIncome(side === 'in');
            setAmount(range.num1, range.num2, side === 'in');
          }}
        />
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          color: gw.muted,
        }}
      >
        <BigAmount
          // Starts over when a range becomes one amount, or the reverse
          key={`first-${amountOp}`}
          label={amountOp === 'isbetween' ? t('Lowest amount') : t('Amount')}
          amount={range.num1}
          isHalf={amountOp === 'isbetween'}
          currencyCode={currencyCode}
          onChange={amount => setAmount(amount, range.num2)}
        />
        {amountOp === 'isbetween' && (
          <>
            <Trans>and</Trans>
            <BigAmount
              label={t('Highest amount')}
              amount={range.num2}
              isHalf
              currencyCode={currencyCode}
              onChange={amount => setAmount(range.num1, amount)}
            />
          </>
        )}
        {currencyCode && <span>{currencyCode}</span>}
      </div>

      <div style={{ display: 'flex' }}>
        <Segments<AmountOp>
          label={t('How sure is the amount?')}
          options={[
            ['is', t('Exactly')],
            ['isapprox', t('About')],
            ['isbetween', t('Between')],
          ]}
          value={amountOp}
          onChange={value =>
            dispatch({ type: 'set-field', field: 'amountOp', value })
          }
        />
      </div>

      <PhoneCard>
        <FieldRow
          icon="shop"
          label={isIncome ? t('From') : t('Paid to')}
          value={fields.payee ? payees[fields.payee]?.name : ''}
          placeholder={t('Shop, person or company')}
          onPress={() => pick('payee')}
        />
        <FieldRow
          icon="accounts"
          label={t('Account')}
          value={accounts.find(each => each.id === fields.account)?.name}
          placeholder={t('Choose an account')}
          onPress={() => pick('account')}
        />
        <TextRow
          icon="note"
          label={t('Name')}
          value={fields.name ?? ''}
          placeholder={t('If you like')}
          onChange={value =>
            dispatch({ type: 'set-field', field: 'name', value })
          }
        />
      </PhoneCard>

      <Section title={t('When')}>
        <WhenRows
          date={fields.date}
          nextDate={schedule.next_date}
          upcomingDates={upcomingDates}
          onChange={value =>
            dispatch({ type: 'set-field', field: 'date', value })
          }
        />
      </Section>

      <PhoneCard>
        <SwitchRow
          title={t('Add it by itself')}
          note={t('The payment is written down on its day')}
          isOn={fields.posts_transaction}
          onChange={value =>
            dispatch({ type: 'set-field', field: 'posts_transaction', value })
          }
        />
        <ShownAhead
          value={fields.custom_upcoming_length}
          onChange={value =>
            dispatch({
              type: 'set-field',
              field: 'custom_upcoming_length',
              value,
            })
          }
        />
      </PhoneCard>

      <Section
        title={
          adding ? t('Payments that look like this') : t('Payments so far')
        }
      >
        {!adding && (
          <div style={{ display: 'flex' }}>
            <Segments
              label={t('Which payments')}
              options={[
                ['linked', t('Of this bill')],
                ['matched', t('That look like it')],
              ]}
              value={transactionsMode}
              onChange={onSwitchTransactions}
            />
          </div>
        )}
        <PaymentPicks
          key={transactionsMode}
          transactions={transactions}
          selected={selected}
          empty={
            transactionsMode === 'matched'
              ? t('No payment looks like this one.')
              : t('None yet. A payment joins the bill when it is paid.')
          }
        />
        {adding && transactions.length > 0 && (
          <p style={{ margin: '0 4px', color: gw.muted, fontSize: 13 }}>
            <Trans>
              Tick the ones that belong to it. They join it when you save.
            </Trans>
          </p>
        )}
        {!adding && ticked.length > 0 && (
          <WideButton
            onClick={() =>
              void (transactionsMode === 'linked'
                ? onUnlinkTransactions(ticked)
                : onLinkTransactions(ticked, schedule.id))
            }
            style={{ flex: 'none' }}
          >
            {transactionsMode === 'linked'
              ? t('Take out of this bill ({{number}})', {
                  number: ticked.length,
                })
              : t('Add to this bill ({{number}})', { number: ticked.length })}
          </WideButton>
        )}
      </Section>

      {!adding && schedule.rule && (
        <PhoneCard>
          <LinkRow
            icon="bolt"
            title={t('Edit as rule')}
            note={
              isCustom
                ? t('This bill has conditions or actions of its own')
                : t('For more conditions, or a category')
            }
            onClick={() => schedule.rule && onEditRule(schedule.rule)}
          />
        </PhoneCard>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      <span id={id}>
        <SectionLabel>{title}</SectionLabel>
      </span>
      {children}
    </section>
  );
}

function BigAmount({
  label,
  amount,
  isHalf,
  currencyCode,
  onChange,
}: {
  label: string;
  /** In cents; the sign is chosen above it. */
  amount: number;
  isHalf: boolean;
  currencyCode?: string;
  onChange: (amount: number) => void;
}) {
  const format = useFormat();
  const { forEdit } = useEditFormat(currencyCode);
  const shown = (value: number) =>
    value === 0 ? '' : forEdit(Math.abs(value));
  const [text, setText] = useState(() => shown(amount));
  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      value={text}
      placeholder={forEdit(0)}
      onFocus={event => event.target.select()}
      onChange={event => {
        setText(event.target.value);
        onChange(Math.abs(format.fromEdit(event.target.value, 0) ?? 0));
      }}
      onBlur={() => setText(shown(amount))}
      style={{
        width: isHalf ? '40%' : '100%',
        minWidth: 0,
        height: 60,
        border: 0,
        outline: 'none',
        background: 'transparent',
        color: gw.gold,
        font: 'inherit',
        fontSize: isHalf ? 28 : 42,
        fontWeight: 700,
        fontVariantNumeric: 'tabular-nums',
        letterSpacing: '-0.02em',
        textAlign: 'center',
      }}
    />
  );
}

function WhenRows({
  date,
  nextDate,
  upcomingDates,
  onChange,
}: {
  date: ScheduleFormFields['date'];
  nextDate?: string;
  upcomingDates: null | string[];
  onChange: (value: string | RecurConfig) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const today = monthUtils.currentDay();
  const startOf = (value: string | RecurConfig) =>
    typeof value === 'string' ? value : value.start;
  // What the two choices below start from: only what changes is written
  const [base, setBase] = useState(() => ({
    current: date ?? today,
    day: nextDate ?? (date ? startOf(date) : today),
  }));
  const [day, setDay] = useState(base.day);
  const [repeat, setRepeat] = useState<RepeatKey>(() =>
    repeatKeyFor(base.current),
  );

  function change(nextDay: string, nextRepeat: RepeatKey) {
    setDay(nextDay);
    setRepeat(nextRepeat);
    onChange(
      changedDateValue({
        repeat: nextRepeat,
        date: nextDay,
        current: base.current,
        nextDate: base.day,
      }) ?? base.current,
    );
  }

  const options: Array<[RepeatKey, string]> = [
    ['never', t('Never')],
    ['weekly', t('Every week')],
    ['every-other-week', t('Every other week')],
    ['twice-a-month', t('Twice a month')],
    ['every-4-weeks', t('Every 4 weeks')],
    ['monthly', t('Every month')],
    ['every-other-month', t('Every other month')],
    ['every-3-months', t('Every 3 months')],
    ['every-4-months', t('Every 4 months')],
    ['twice-a-year', t('Twice a year')],
    ['yearly', t('Every year')],
    ['every-other-year', t('Every other year')],
  ];
  if (repeat === 'custom' || repeatKeyFor(base.current) === 'custom') {
    options.push(['custom', t('Its own way')]);
  }

  const next = upcomingDates?.map(each =>
    monthUtils.format(
      each,
      each.slice(0, 4) === today.slice(0, 4) ? 'd MMM' : 'd MMM yyyy',
      locale,
    ),
  );

  return (
    <>
      <PhoneCard>
        <DateRow
          label={t('Next time')}
          date={day}
          onChange={value => change(value, repeat)}
        />
        <SelectRow
          icon="repeat"
          label={t('Repeats')}
          options={options}
          value={repeat}
          onChange={value => change(day, value)}
        />
        {date != null && typeof date !== 'string' && (
          <div className={phoneFieldsClass} style={{ padding: '8px 0 12px' }}>
            <RecurringSchedulePicker
              value={date}
              onChange={config => {
                setBase({ current: config, day: config.start });
                setDay(config.start);
                setRepeat(repeatKeyFor(config));
                onChange(config);
              }}
              buttonStyle={{ width: '100%', whiteSpace: 'normal' }}
            />
          </div>
        )}
      </PhoneCard>
      {next && next.length > 1 && (
        <p style={{ margin: '0 4px', color: gw.muted, fontSize: 13 }}>
          {t('Coming up: {{dates}}', { dates: next.join(', ') })}
        </p>
      )}
    </>
  );
}

function ShownAhead({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const { t } = useTranslation();
  const isPreset = UPCOMING_LENGTH_PRESET_OPTIONS.some(
    option => option.value === value,
  );
  const isOwn = value != null && !isPreset;
  return (
    <>
      <SelectRow
        icon="calendar"
        label={t('Show it ahead')}
        options={[
          ['', t('As usual')],
          ...UPCOMING_LENGTH_PRESET_OPTIONS.map(
            option => [option.value, t(option.labelKey)] as const,
          ),
          ['custom', t('Another time')],
        ]}
        value={value == null ? '' : isPreset ? value : 'custom'}
        onChange={picked =>
          onChange(
            picked === '' ? null : picked === 'custom' ? '1-day' : picked,
          )
        }
      />
      {isOwn && (
        <div className={phoneFieldsClass} style={{ paddingBottom: 12 }}>
          <CustomUpcomingLength
            tempValue={
              /^[1-9]\d*-(day|week|month|year)$/.test(value) ? value : '1-day'
            }
            onChange={onChange}
          />
        </div>
      )}
    </>
  );
}
