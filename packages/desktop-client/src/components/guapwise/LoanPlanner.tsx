import { useRef, useState } from 'react';
import type { ComponentProps, ReactNode, RefObject } from 'react';
import { Dialog, Modal, ModalOverlay } from 'react-aria-components';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { useSheetValue } from '#hooks/useSheetValue';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { accountBalance } from '#spreadsheet/bindings';

import { AccountCurrencyButton } from './AccountCurrency';
import {
  accountTypeOf,
  familyOf,
  switchableTypes,
  useAccountTypeLabels,
} from './accountTypes';
import type { AccountType } from './accountTypes';
import { GwPopover } from './GwPopover';
import { HoldingsButton } from './Holdings';
import { firstPaymentMonth, readLoanSettings, simulate } from './loanPlan';
import type { LoanRun, LoanSettings } from './loanPlan';
import { PayInNPlansButton } from './PayInN';
import { ChevronDownIcon } from './PlanTable';
import { Divider, Line } from './SideCards';
import { EditorButton, Field, inputClass } from './TargetEditor';
import { gw } from './tokens';
import { formatIn, useFx } from './useCurrency';
import { MonthPicker } from './ViewOptions';

/**
 * The account's type under its name, with a pop-up to change it. Loans get
 * the Loan planner beside it.
 */
export function AccountTypeBar({ account }: { account: AccountEntity }) {
  const balance =
    useSheetValue<'account', 'balance'>(accountBalance(account.id)) ?? 0;
  const [savedType, setSavedType] = useSyncedPref(
    `guapwise-account-type-${account.id}`,
  );
  const type = accountTypeOf(account, savedType, balance);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <TypePicker type={type} onChange={setSavedType} />
      <AccountCurrencyButton account={account} />
      <HoldingsButton account={account} />
      {/* Pay later accounts list their Pay in N plans. */}
      {type === 'pay-later' && <PayInNPlansButton account={account} />}
      {/* Loans, and anything else that is owed, get the loan panel below. */}
    </div>
  );
}

function TypePicker({
  type,
  onChange,
}: {
  type: AccountType;
  onChange: (type: AccountType) => void;
}) {
  const { t } = useTranslation();
  const labels = useAccountTypeLabels();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        title={t('Change account type')}
        onClick={() => setIsOpen(true)}
        className={smallButtonClass}
      >
        {labels.types[type]}
        <ChevronDownIcon />
      </button>
      <AccountTypePopover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        type={type}
        onChange={onChange}
      />
    </>
  );
}

type AccountTypePopoverProps = {
  triggerRef: RefObject<HTMLElement | null>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  type: AccountType;
  onChange: (type: AccountType) => void;
  placement?: ComponentProps<typeof GwPopover>['placement'];
};

/** The pop-up that changes an account's type. */
export function AccountTypePopover({
  triggerRef,
  isOpen,
  onOpenChange,
  type,
  onChange,
  placement = 'bottom start',
}: AccountTypePopoverProps) {
  const labels = useAccountTypeLabels();
  const options = switchableTypes(type);
  const families = [...new Set(options.map(familyOf))];

  return (
    <GwPopover
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement={placement}
      width={280}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
          <Trans>Account type</Trans>
        </h3>
        {families.map(family => (
          <div
            key={family}
            role="group"
            aria-label={labels.families[family]}
            style={{ display: 'flex', flexDirection: 'column', gap: 2 }}
          >
            <span style={{ fontSize: 12, fontWeight: 600, color: gw.muted }}>
              {labels.families[family]}
            </span>
            {options
              .filter(option => familyOf(option) === family)
              .map(option => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={option === type}
                  onClick={() => {
                    onChange(option);
                    onOpenChange(false);
                  }}
                  className={css({
                    padding: '5px 10px',
                    borderRadius: 8,
                    border: 0,
                    background: option === type ? gw.goldSoft : 'transparent',
                    color: option === type ? gw.gold : gw.text,
                    font: 'inherit',
                    fontSize: 14,
                    textAlign: 'left',
                    cursor: 'pointer',
                    '&:hover': { background: gw.tile },
                  })}
                >
                  {labels.types[option]}
                </button>
              ))}
          </div>
        ))}
        <span style={{ fontSize: 12, color: gw.muted }}>
          {familyOf(type) === 'budget' ? (
            <Trans>
              Budget accounts can switch between these types. To track an
              account outside the budget, add it as a loan or tracking account.
            </Trans>
          ) : (
            <Trans>
              Loans and tracking accounts can switch between these types, for
              example a debt tracked as a liability can become a loan.
            </Trans>
          )}
        </span>
      </div>
    </GwPopover>
  );
}

/** The sidebar's right-click "Change account type" pop-up. */
export function AccountTypeMenu({
  account,
  triggerRef,
  onClose,
}: {
  account: AccountEntity;
  triggerRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const [type, setType] = useAccountType(account);
  return (
    <AccountTypePopover
      triggerRef={triggerRef}
      isOpen
      onOpenChange={isOpen => {
        if (!isOpen) {
          onClose();
        }
      }}
      type={type}
      onChange={setType}
      placement="right"
    />
  );
}

/** An account's type, saved or worked out from its balance. */
export function useAccountType(account: AccountEntity) {
  const balance =
    useSheetValue<'account', 'balance'>(accountBalance(account.id)) ?? 0;
  const [savedType, setSavedType] = useSyncedPref(
    `guapwise-account-type-${account.id}`,
  );
  return [accountTypeOf(account, savedType, balance), setSavedType] as const;
}

export const smallButtonClass = css({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  minHeight: 30,
  padding: '0 10px',
  borderRadius: 8,
  border: `1px solid ${gw.line}`,
  background: gw.surfaceRaised,
  color: gw.lilac,
  font: 'inherit',
  fontSize: 13,
  fontWeight: 500,
  cursor: 'pointer',
  '&:hover': { background: gw.tile, color: gw.text },
});

/** Amounts of a loan, in the loan's own currency. */
export function useLoanMoney(accountId: string) {
  const format = useFormat();
  const code = useFx().currencyOf(accountId)?.code;
  return (cents: number, isShort = false) => {
    if (!code) {
      return format(cents, isShort ? 'financial-no-decimals' : 'financial');
    }
    const text = formatIn(
      isShort ? Math.round(cents / 100) * 100 : cents,
      code,
    );
    return isShort ? text.replace(/[.,]00(?=\D*$)/, '') : text;
  };
}

export function LoanPlannerButton({
  account,
  owed,
  label,
}: {
  account: AccountEntity;
  owed: number;
  label?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={smallButtonClass}
      >
        <ChartIcon />
        {label ?? <Trans>Loan planner</Trans>}
      </button>
      <ModalOverlay
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        isDismissable
        className={css({
          position: 'fixed',
          inset: 0,
          zIndex: 1000,
          display: 'grid',
          placeItems: 'center',
          padding: 16,
          background: gw.backdrop,
        })}
      >
        <Modal
          className={css({
            width: 'min(860px, 100%)',
            maxHeight: '100%',
            overflowY: 'auto',
            borderRadius: 18,
            background: gw.surface,
            border: `1px solid ${gw.line}`,
            boxShadow: gw.shadow,
            color: gw.text,
            fontFamily: gw.font,
          })}
        >
          <Dialog
            aria-label={account.name}
            className={css({ outline: 'none' })}
          >
            <LoanPlanner
              account={account}
              owed={owed}
              onClose={() => setIsOpen(false)}
            />
          </Dialog>
        </Modal>
      </ModalOverlay>
    </>
  );
}

/**
 * The Loan planner: when the loan will be paid off at the usual payment, and
 * what paying a bit more each month, or once, saves in time and interest.
 * Repayments can start later than now, as for a prêt d'honneur or a student
 * loan.
 */
function LoanPlanner({
  account,
  owed,
  onClose,
}: {
  account: AccountEntity;
  owed: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const money = useLoanMoney(account.id);
  const [savedValue, setSavedValue] = useSyncedPref(
    `guapwise-loan-${account.id}`,
  );
  const saved = readLoanSettings(savedValue);
  const thisMonth = monthUtils.currentMonth();
  const [settings, setSettings] = useState<LoanSettings>(saved);
  const [rateText, setRateText] = useState(String(saved.rate || ''));
  const [paymentText, setPaymentText] = useState(amountText(saved.payment));
  const [extraText, setExtraText] = useState(amountText(saved.extra));
  const [oneTimeText, setOneTimeText] = useState(amountText(saved.oneTime));

  function amountText(amount: number) {
    return amount ? format.forEdit(amount) : '';
  }

  const update = (next: Partial<LoanSettings>) =>
    setSettings({ ...settings, ...next });

  const common = {
    owed,
    annualRate: settings.rate,
    payment: settings.payment,
    fromMonth: thisMonth,
    startMonth: settings.startMonth,
    accruesBeforeStart: settings.accruesBeforeStart,
  };
  const base = simulate(common);
  const plan = simulate({
    ...common,
    extra: settings.extra,
    oneTime: settings.oneTime,
    oneTimeMonth: settings.oneTimeMonth,
  });
  const hasExtras = settings.extra > 0 || settings.oneTime > 0;
  const monthName = (month: string | null) =>
    month == null
      ? t('Never at this payment')
      : monthUtils.format(month, 'MMMM yyyy');
  const duration = (months: number) =>
    months >= 12
      ? t('{{years}} yr {{months}} mo', {
          years: Math.floor(months / 12),
          months: months % 12,
        })
      : t('{{months}} mo', { months });

  const save = () => {
    setSavedValue(JSON.stringify(settings));
    onClose();
  };

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(220px, 260px) 1fr',
        minHeight: 420,
      }}
    >
      <header
        style={{
          gridColumn: '1 / -1',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 20px',
          borderBottom: `1px solid ${gw.line}`,
        }}
      >
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
          {t('Extra payments · {{name}}', { name: account.name })}
        </h2>
        <span style={{ fontSize: 14, color: gw.muted }}>
          <PrivacyFilter>
            {t('Still owed: {{amount}}', {
              amount: money(owed),
            })}
          </PrivacyFilter>
        </span>
      </header>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          padding: 20,
          borderRight: `1px solid ${gw.line}`,
        }}
      >
        <Field label={t('Interest rate (% a year)')}>
          <input
            inputMode="decimal"
            value={rateText}
            placeholder="0"
            onChange={event => {
              setRateText(event.target.value);
              update({
                rate: Number(event.target.value.replace(',', '.')) || 0,
              });
            }}
            className={inputClass}
          />
        </Field>
        <Field label={t('Monthly payment')}>
          <input
            inputMode="decimal"
            value={paymentText}
            placeholder="0.00"
            onChange={event => {
              setPaymentText(event.target.value);
              update({ payment: format.fromEdit(event.target.value, 0) ?? 0 });
            }}
            className={inputClass}
          />
        </Field>
        <Field label={t('Repayments start')}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={checkLabel}>
              <input
                type="checkbox"
                checked={settings.startMonth != null}
                onChange={event =>
                  update({
                    startMonth: event.target.checked
                      ? monthUtils.addMonths(thisMonth, 1)
                      : null,
                  })
                }
                style={checkStyle}
              />
              <Trans>Later, not right away</Trans>
            </label>
            {settings.startMonth != null && (
              <>
                <MonthPicker
                  month={settings.startMonth}
                  fromYear={Number(thisMonth.slice(0, 4))}
                  toYear={Number(thisMonth.slice(0, 4)) + 40}
                  onChange={month => update({ startMonth: month })}
                />
                <label style={checkLabel}>
                  <input
                    type="checkbox"
                    checked={settings.accruesBeforeStart}
                    onChange={event =>
                      update({ accruesBeforeStart: event.target.checked })
                    }
                    style={checkStyle}
                  />
                  <Trans>Interest builds up until then</Trans>
                </label>
              </>
            )}
          </div>
        </Field>
        <Divider />
        <Field label={t('Extra each month')}>
          <input
            inputMode="decimal"
            value={extraText}
            placeholder="0.00"
            onChange={event => {
              setExtraText(event.target.value);
              update({ extra: format.fromEdit(event.target.value, 0) ?? 0 });
            }}
            className={inputClass}
          />
        </Field>
        <Field label={t('One-off extra payment')}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <input
              inputMode="decimal"
              value={oneTimeText}
              placeholder="0.00"
              onChange={event => {
                setOneTimeText(event.target.value);
                update({
                  oneTime: format.fromEdit(event.target.value, 0) ?? 0,
                });
              }}
              className={inputClass}
            />
            {settings.oneTime > 0 && (
              <MonthPicker
                label={t('In')}
                month={
                  settings.oneTimeMonth ??
                  firstPaymentMonth(settings.startMonth, thisMonth)
                }
                fromYear={Number(thisMonth.slice(0, 4))}
                toYear={Number(thisMonth.slice(0, 4)) + 40}
                onChange={month => update({ oneTimeMonth: month })}
              />
            )}
          </div>
        </Field>
        <button
          type="button"
          onClick={() => {
            setSettings({
              ...settings,
              extra: 0,
              oneTime: 0,
              oneTimeMonth: null,
            });
            setExtraText('');
            setOneTimeText('');
          }}
          className={css({
            alignSelf: 'flex-start',
            padding: 0,
            border: 0,
            background: 'transparent',
            color: gw.lilac,
            font: 'inherit',
            fontSize: 13,
            cursor: 'pointer',
            '&:hover': { textDecoration: 'underline' },
          })}
        >
          <Trans>Clear the extras</Trans>
        </button>
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          padding: 20,
          minWidth: 0,
        }}
      >
        {settings.payment > 0 || settings.oneTime > 0 ? (
          <>
            <PayoffChart
              accountId={account.id}
              base={base}
              plan={hasExtras ? plan : null}
              fromMonth={thisMonth}
            />
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: hasExtras ? '1fr 1fr' : '1fr',
                gap: 10,
              }}
            >
              <Stat
                label={hasExtras ? t('Paid off, as things are') : t('Paid off')}
                value={monthName(base.payoffMonth)}
                isMuted={hasExtras}
              />
              {hasExtras && (
                <Stat
                  label={t('Paid off, with the extras')}
                  value={monthName(plan.payoffMonth)}
                />
              )}
            </div>
            {hasExtras &&
              plan.months != null &&
              (base.months == null || base.months > plan.months) && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 10,
                    padding: 12,
                    borderRadius: 12,
                    background: gw.readyBg,
                    color: gw.white,
                    textAlign: 'center',
                  }}
                >
                  <Saving
                    label={t('Sooner')}
                    value={
                      base.months == null
                        ? t('Ends at last')
                        : duration(base.months - plan.months)
                    }
                  />
                  <Saving
                    label={t('Less interest')}
                    value={
                      base.months == null
                        ? '—'
                        : money(base.interest - plan.interest)
                    }
                  />
                </div>
              )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Line label={t('Left to repay')} value={money(owed)} />
              <Line
                label={t('Interest on the way')}
                value={
                  (hasExtras ? plan : base).months == null
                    ? '—'
                    : money((hasExtras ? plan : base).interest)
                }
              />
              <Divider />
              <Line
                label={t('Total to pay')}
                value={
                  (hasExtras ? plan : base).months == null
                    ? '—'
                    : money(owed + (hasExtras ? plan : base).interest)
                }
                isBold
              />
            </div>
          </>
        ) : (
          <div
            style={{
              flex: 1,
              display: 'grid',
              placeItems: 'center',
              color: gw.muted,
              fontSize: 14,
              textAlign: 'center',
            }}
          >
            <Trans>
              Enter the monthly payment (and when repayments start, if later) to
              see when this loan is paid off.
            </Trans>
          </div>
        )}
        <div
          style={{
            display: 'flex',
            gap: 8,
            justifyContent: 'flex-end',
            marginTop: 'auto',
          }}
        >
          <EditorButton onPress={onClose}>
            <Trans>Cancel</Trans>
          </EditorButton>
          <EditorButton isPrimary onPress={save}>
            <Trans>Save plan</Trans>
          </EditorButton>
        </div>
      </div>
    </div>
  );
}

const checkLabel = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 13,
  color: gw.text,
  cursor: 'pointer',
} as const;

const checkStyle = {
  accentColor: gw.gold,
  width: 15,
  height: 15,
  margin: 0,
} as const;

function Stat({
  label,
  value,
  isMuted,
}: {
  label: string;
  value: string;
  isMuted?: boolean;
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        padding: '10px 12px',
        borderRadius: 12,
        background: gw.surfaceRaised,
      }}
    >
      <span style={{ fontSize: 12, color: gw.muted }}>{label}</span>
      <span
        style={{
          fontSize: 17,
          fontWeight: 600,
          color: isMuted ? gw.muted : gw.gold,
        }}
      >
        {value}
      </span>
    </div>
  );
}

function Saving({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span style={{ fontSize: 17, fontWeight: 600 }}>
        <PrivacyFilter>{value}</PrivacyFilter>
      </span>
      <span style={{ fontSize: 12, opacity: 0.85 }}>{label}</span>
    </div>
  );
}

const CHART_WIDTH = 520;
const CHART_HEIGHT = 190;
const PAD = { top: 10, right: 12, bottom: 24, left: 56 };

/** The balance falling to zero: as things are, and with the extras. */
export function PayoffChart({
  base,
  plan,
  fromMonth,
  accountId,
}: {
  accountId: string;
  base: LoanRun;
  plan: LoanRun | null;
  fromMonth: string;
}) {
  const { t } = useTranslation();
  const money = useLoanMoney(accountId);
  const runs = plan ? [base, plan] : [base];
  // Never-ending runs are drawn for 10 years, so the chart stays readable.
  const length = Math.min(
    Math.max(...runs.map(run => run.balances.length)),
    base.months == null ? 121 : 1201,
  );
  const top = Math.max(...runs.flatMap(run => run.balances.slice(0, length)));
  const x = (index: number) =>
    PAD.left +
    (index / Math.max(1, length - 1)) * (CHART_WIDTH - PAD.left - PAD.right);
  const y = (value: number) =>
    PAD.top +
    (1 - value / Math.max(1, top)) * (CHART_HEIGHT - PAD.top - PAD.bottom);
  const path = (run: LoanRun) =>
    run.balances
      .slice(0, length)
      .map(
        (value, index) =>
          `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)} ${y(value).toFixed(1)}`,
      )
      .join(' ');

  // A label every year or so along the bottom.
  const years = Math.max(1, Math.round(length / 12 / 6));
  const ticks: number[] = [];
  for (let index = 0; index < length; index += 12 * years) ticks.push(index);

  return (
    <figure style={{ margin: 0 }}>
      <svg
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        width="100%"
        role="img"
        aria-label={t('What is still owed over time')}
        style={{ display: 'block' }}
      >
        {[0, 0.5, 1].map(share => (
          <g key={share}>
            <line
              x1={PAD.left}
              x2={CHART_WIDTH - PAD.right}
              y1={y(top * share)}
              y2={y(top * share)}
              stroke={gw.line}
              strokeWidth="1"
            />
            <text
              x={PAD.left - 8}
              y={y(top * share) + 4}
              textAnchor="end"
              fontSize="11"
              fill={gw.muted}
            >
              {money(Math.round(top * share), true)}
            </text>
          </g>
        ))}
        {ticks.map(index => (
          <text
            key={index}
            x={x(index)}
            y={CHART_HEIGHT - 6}
            textAnchor="middle"
            fontSize="11"
            fill={gw.muted}
          >
            {monthUtils.format(monthUtils.addMonths(fromMonth, index), 'yyyy')}
          </text>
        ))}
        <path
          d={path(base)}
          fill="none"
          stroke={plan ? gw.muted : gw.gold}
          strokeWidth="2"
          strokeDasharray={plan ? '5 4' : undefined}
        />
        {plan && (
          <path d={path(plan)} fill="none" stroke={gw.gold} strokeWidth="2.5" />
        )}
      </svg>
      {plan && (
        <figcaption
          style={{
            display: 'flex',
            gap: 16,
            fontSize: 12,
            color: gw.muted,
            marginTop: 4,
          }}
        >
          <Legend colour={gw.muted} isDashed>
            <Trans>As things are</Trans>
          </Legend>
          <Legend colour={gw.gold}>
            <Trans>With the extras</Trans>
          </Legend>
        </figcaption>
      )}
    </figure>
  );
}

function Legend({
  colour,
  isDashed,
  children,
}: {
  colour: string;
  isDashed?: boolean;
  children: ReactNode;
}) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <svg width="18" height="4" aria-hidden="true">
        <line
          x1="0"
          x2="18"
          y1="2"
          y2="2"
          stroke={colour}
          strokeWidth="2.5"
          strokeDasharray={isDashed ? '4 3' : undefined}
        />
      </svg>
      {children}
    </span>
  );
}

function ChartIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 4v16h16" />
      <path d="M7 8c4 0 6 4 13 9" />
    </svg>
  );
}
