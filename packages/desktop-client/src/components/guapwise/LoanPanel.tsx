import { useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import { fromBase } from '@actual-app/core/shared/guapwise-currency';
import type { GwTarget } from '@actual-app/core/shared/guapwise-targets';
import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { PrivacyFilter } from '#components/PrivacyFilter';
import { useAccountBalances } from '#hooks/useAccountBalances';
import { useAccounts } from '#hooks/useAccounts';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { SheetNameProvider } from '#hooks/useSheetName';
import { useSheetValue } from '#hooks/useSheetValue';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { useSelector } from '#redux';
import { accountBalance } from '#spreadsheet/bindings';

import { accountTypeOf, familyOf } from './accountTypes';
import { useKeptNumbers } from './CategoryAccounts';
import { GwPopover } from './GwPopover';
import {
  isRepayChoiceDue,
  readLoanSettings,
  repaySources,
  savingsCoverage,
  savingsDueDate,
  simulate,
  withKeptAccount,
} from './loanPlan';
import type { LoanSettings } from './loanPlan';
import {
  LoanPlannerButton,
  PayoffChart,
  smallButtonClass,
  useLoanMoney,
} from './LoanPlanner';
import { splitEmoji } from './planUtils';
import { Card, Divider, Line } from './SideCards';
import { EditorButton, Field, inputClass } from './TargetEditor';
import { gw } from './tokens';
import { useFx } from './useCurrency';
import { useSaveTarget, useTargets } from './useTarget';
import {
  isKeepType,
  useAccountTypes,
  useCategoryAccounts,
  useSaveCategoryAccounts,
} from './usualAccounts';
import { MonthPicker } from './ViewOptions';

/**
 * GuapWise's loan screen: above a loan's transactions, what is owed and on
 * what terms, when it is paid off, and how much of it the savings kept for
 * it already cover (Emergency moat and the LEP against a prêt d'honneur).
 * Shown for loans, and for anything else outside the budget that is owed.
 */
/** What is still owed, or null when the account isn't a loan or debt. */
function useOwed(account: AccountEntity) {
  const balance =
    useSheetValue<'account', 'balance'>(accountBalance(account.id)) ?? 0;
  const [savedType] = useSyncedPref(`guapwise-account-type-${account.id}`);
  const type = accountTypeOf(account, savedType, balance);
  const isOwed =
    type !== 'pay-later' &&
    !account.closed &&
    (familyOf(type) === 'loan' || (Boolean(account.offbudget) && balance < 0));
  return isOwed ? balance : null;
}

export function LoanPanel({ account }: { account: AccountEntity }) {
  const balance = useOwed(account);
  if (balance == null) return null;
  return (
    <SheetNameProvider
      name={monthUtils.sheetForMonth(monthUtils.currentMonth())}
    >
      <LoanCards account={account} owed={Math.max(0, -balance)} />
    </SheetNameProvider>
  );
}

/**
 * The phone register's version: one "Loan plan" line that opens the same
 * cards, so the transactions stay on screen.
 */
export function MobileLoanPanel({ account }: { account: AccountEntity }) {
  const balance = useOwed(account);
  const [isOpen, setIsOpen] = useState(false);
  if (balance == null) return null;
  return (
    <div style={{ padding: '8px 12px 0' }}>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(open => !open)}
        className={css({
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          width: '100%',
          minHeight: 44,
          padding: '0 14px',
          borderRadius: 12,
          border: `1px solid ${gw.line}`,
          background: gw.surface,
          color: gw.text,
          font: 'inherit',
          fontSize: 15,
          fontWeight: 600,
          cursor: 'pointer',
        })}
      >
        <Trans>Loan plan</Trans>
        <span aria-hidden="true" style={{ color: gw.muted }}>
          {isOpen ? '▴' : '▾'}
        </span>
      </button>
      {isOpen && (
        <SheetNameProvider
          name={monthUtils.sheetForMonth(monthUtils.currentMonth())}
        >
          <LoanCards account={account} owed={Math.max(0, -balance)} />
        </SheetNameProvider>
      )}
    </div>
  );
}

function useLoanSettings(accountId: string) {
  const [value, setValue] = useSyncedPref(`guapwise-loan-${accountId}`);
  const settings = readLoanSettings(value);
  const save = (next: Partial<LoanSettings>) =>
    setValue(JSON.stringify({ ...settings, ...next }));
  return [settings, save] as const;
}

function LoanCards({
  account,
  owed,
}: {
  account: AccountEntity;
  owed: number;
}) {
  const { t } = useTranslation();
  const money = useLoanMoney(account.id);
  const [settings, saveSettings] = useLoanSettings(account.id);
  const thisMonth = monthUtils.currentMonth();
  const run = simulate({
    owed,
    annualRate: settings.rate,
    payment: settings.payment,
    fromMonth: thisMonth,
    startMonth: settings.startMonth,
    accruesBeforeStart: settings.accruesBeforeStart,
  });
  const detailsRef = useRef<HTMLButtonElement>(null);
  const [isEditing, setIsEditing] = useState(false);
  const isLater =
    settings.startMonth != null && settings.startMonth > thisMonth;
  const monthName = (month: string) => monthUtils.format(month, 'MMMM yyyy');
  const timeLeft = (months: number) =>
    months >= 12
      ? t('{{years}} yr {{months}} mo', {
          years: Math.floor(months / 12),
          months: months % 12,
        })
      : t('{{months}} mo', { months });

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
        gap: 12,
        marginTop: 14,
        maxWidth: 1180,
      }}
    >
      <Card
        title={t('Loan details')}
        action={
          <button
            ref={detailsRef}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={isEditing}
            onClick={() => setIsEditing(true)}
            className={smallButtonClass}
          >
            <Trans>Edit</Trans>
          </button>
        }
      >
        <Line label={t('Still owed')} value={money(owed)} />
        <Line
          label={t('Interest rate')}
          value={t('{{rate}}% a year', {
            rate: settings.rate.toLocaleString(undefined, {
              maximumFractionDigits: 3,
            }),
          })}
        />
        <Line
          label={t('Monthly payment')}
          value={settings.payment > 0 ? money(settings.payment) : t('Not set')}
        />
        <Line
          label={t('Repayments')}
          value={
            isLater && settings.startMonth
              ? t('From {{month}}', { month: monthName(settings.startMonth) })
              : t('Running')
          }
        />
        <LoanDetailsPopover
          triggerRef={detailsRef}
          isOpen={isEditing}
          onOpenChange={setIsEditing}
          settings={settings}
          onSave={saveSettings}
        />
      </Card>

      <Card
        title={t('Paying it off')}
        action={
          <LoanPlannerButton
            account={account}
            owed={owed}
            label={t('Try extra payments')}
          />
        }
      >
        {settings.payment > 0 ? (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 12, color: gw.muted }}>
                <Trans>Paid off</Trans>
              </span>
              <span style={{ fontSize: 20, fontWeight: 700, color: gw.gold }}>
                {run.payoffMonth
                  ? monthName(run.payoffMonth)
                  : t('Never at this payment')}
              </span>
            </div>
            {run.months != null && (
              <>
                <Line label={t('Time left')} value={timeLeft(run.months)} />
                <Line
                  label={t('Interest to come')}
                  value={money(run.interest)}
                />
              </>
            )}
            <PayoffChart
              accountId={account.id}
              base={run}
              plan={null}
              fromMonth={thisMonth}
            />
          </>
        ) : (
          <p style={{ margin: 0, fontSize: 14, color: gw.muted }}>
            <Trans>
              Add the monthly payment under Edit to see when this loan is paid
              off.
            </Trans>
          </p>
        )}
      </Card>

      <SavingsCard
        account={account}
        owed={owed}
        settings={settings}
        onSave={saveSettings}
      />
    </div>
  );
}

function LoanDetailsPopover({
  triggerRef,
  isOpen,
  onOpenChange,
  settings,
  onSave,
}: {
  triggerRef: RefObject<HTMLElement | null>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  settings: LoanSettings;
  onSave: (next: Partial<LoanSettings>) => void;
}) {
  return (
    <GwPopover
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement="bottom end"
      width={320}
    >
      {isOpen && (
        <LoanDetailsForm
          settings={settings}
          onSave={next => {
            onSave(next);
            onOpenChange(false);
          }}
          onCancel={() => onOpenChange(false)}
        />
      )}
    </GwPopover>
  );
}

/** Rate, monthly payment and when repayments start; also used at setup. */
export function LoanDetailsForm({
  settings,
  onSave,
  onCancel,
}: {
  settings: Pick<
    LoanSettings,
    'rate' | 'payment' | 'startMonth' | 'accruesBeforeStart'
  >;
  onSave: (next: Partial<LoanSettings>) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const thisMonth = monthUtils.currentMonth();
  const [rateText, setRateText] = useState(
    settings.rate ? String(settings.rate) : '',
  );
  const [paymentText, setPaymentText] = useState(
    settings.payment ? format.forEdit(settings.payment) : '',
  );
  const [startMonth, setStartMonth] = useState(settings.startMonth);
  const [accrues, setAccrues] = useState(settings.accruesBeforeStart);

  return (
    <form
      onSubmit={event => {
        event.preventDefault();
        onSave({
          rate: Number(rateText.replace(',', '.')) || 0,
          payment: format.fromEdit(paymentText, 0) ?? 0,
          startMonth,
          accruesBeforeStart: startMonth != null && accrues,
        });
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
        <Trans>Loan details</Trans>
      </h3>
      <Field label={t('Interest rate (% a year)')}>
        <input
          inputMode="decimal"
          value={rateText}
          placeholder="0"
          onChange={event => setRateText(event.target.value)}
          className={inputClass}
        />
      </Field>
      <Field label={t('Monthly payment')}>
        <input
          inputMode="decimal"
          value={paymentText}
          placeholder="0.00"
          onChange={event => setPaymentText(event.target.value)}
          className={inputClass}
        />
      </Field>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label style={checkRow}>
          <input
            type="checkbox"
            checked={startMonth != null}
            onChange={event =>
              setStartMonth(
                event.target.checked
                  ? monthUtils.addMonths(thisMonth, 1)
                  : null,
              )
            }
          />
          <Trans>Repayments start later</Trans>
        </label>
        {startMonth != null && (
          <>
            <MonthPicker
              month={startMonth}
              fromYear={Number(thisMonth.slice(0, 4))}
              toYear={Number(thisMonth.slice(0, 4)) + 40}
              onChange={setStartMonth}
            />
            <label style={checkRow}>
              <input
                type="checkbox"
                checked={accrues}
                onChange={event => setAccrues(event.target.checked)}
              />
              <Trans>Interest builds up until then</Trans>
            </label>
          </>
        )}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <EditorButton onPress={onCancel}>
          <Trans>Cancel</Trans>
        </EditorButton>
        <EditorButton type="submit" isPrimary>
          <Trans>Save</Trans>
        </EditorButton>
      </div>
    </form>
  );
}

/**
 * The savings kept to repay the loan: a category (the promise in the
 * budget) and the accounts its money sits in (the cash).
 */
function SavingsCard({
  account,
  owed,
  settings,
  onSave,
}: {
  account: AccountEntity;
  owed: number;
  settings: LoanSettings;
  onSave: (next: Partial<LoanSettings>) => void;
}) {
  const { t } = useTranslation();
  const linkRef = useRef<HTMLButtonElement>(null);
  const [isLinking, setIsLinking] = useState(false);
  const { data: categories } = useCategories();
  const category = settings.savingsCategoryId
    ? categories?.list.find(each => each.id === settings.savingsCategoryId)
    : undefined;

  return (
    <Card
      title={t('Savings for this loan')}
      action={
        <button
          ref={linkRef}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={isLinking}
          onClick={() => setIsLinking(true)}
          className={smallButtonClass}
        >
          {category ? <Trans>Change</Trans> : <Trans>Link savings</Trans>}
        </button>
      }
    >
      {category ? (
        <LinkedSavings
          account={account}
          owed={owed}
          settings={settings}
          categoryId={category.id}
          categoryName={category.name}
          onSave={onSave}
        />
      ) : (
        <p style={{ margin: 0, fontSize: 14, color: gw.muted }}>
          <Trans>
            Saving up to repay this loan? Link the category you save in to see
            how much of the debt your savings already cover.
          </Trans>
        </p>
      )}
      <LinkSavingsPopover
        triggerRef={linkRef}
        isOpen={isLinking}
        onOpenChange={setIsLinking}
        categoryId={settings.savingsCategoryId}
        onSave={categoryId => onSave({ savingsCategoryId: categoryId })}
      />
    </Card>
  );
}

function LinkedSavings({
  account,
  owed: owedInLoan,
  settings,
  categoryId,
  categoryName,
  onSave,
}: {
  account: AccountEntity;
  /** In the loan's own currency. */
  owed: number;
  settings: LoanSettings;
  categoryId: string;
  categoryName: string;
  onSave: (next: Partial<LoanSettings>) => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const thisMonth = monthUtils.currentMonth();
  const usual = useCategoryAccounts(categoryId);
  const stored = useAccountBalances(usual.map(each => each.id));
  // Savings and debt are compared in the budget's currency.
  const fx = useFx();
  const owed = fx.toBase(account.id, owedInLoan);
  const balances: Record<string, number | null> = Object.fromEntries(
    Object.entries(stored).map(([id, balance]) => [
      id,
      balance == null ? null : fx.toBase(id, balance),
    ]),
  );
  const types = useAccountTypes(usual, balances);
  const kept = usual.filter(each => {
    const type = types.get(each.id);
    return type != null && isKeepType(type);
  });
  const { available, setAside, gap } = useKeptNumbers(
    categoryId,
    thisMonth,
    kept,
    balances,
  );
  const coverage = savingsCoverage({
    owed,
    saved: setAside,
    startMonth: settings.startMonth,
    currentMonth: thisMonth,
  });
  const share = owed > 0 ? Math.min(1, coverage.covered / owed) : 1;
  const name = splitEmoji(categoryName).label;

  const targets = useTargets(categoryId);
  const saveTarget = useSaveTarget();
  const dueDate = settings.startMonth
    ? savingsDueDate(settings.startMonth)
    : null;
  const suggested: GwTarget | null =
    dueDate && owed > 0
      ? {
          cadence: 'custom',
          amount: owed,
          mode: 'balance',
          due: dueDate,
          repeat: null,
        }
      : null;
  const current = targets[targets.length - 1] ?? null;
  const hasSuggested =
    suggested != null &&
    current != null &&
    current.mode === 'balance' &&
    current.amount === suggested.amount &&
    current.due === suggested.due;

  const isChoiceDue = isRepayChoiceDue(settings, thisMonth);
  // Still saving up: repayments start later and nothing was chosen yet.
  const isPlanning =
    settings.startMonth != null &&
    settings.startMonth > monthUtils.addMonths(thisMonth, 1) &&
    settings.repayChoice == null;
  const sources = repaySources({
    amount: Math.min(owed, setAside),
    available,
    accounts: kept.map(each => ({
      id: each.id,
      isOffBudget: Boolean(each.offbudget),
      balance: balances[each.id] ?? 0,
    })),
  });
  const repayAmount = sources.reduce((sum, each) => sum + each.amount, 0);
  const [isRepaying, setIsRepaying] = useState(false);

  const repay = async () => {
    if (repayAmount <= 0) return;
    setIsRepaying(true);
    await send('guapwise/loan-repay-with-savings', {
      loanId: account.id,
      // Each account gives in its own currency.
      sources: sources.map(({ accountId, amount }) => ({
        accountId,
        amount: Math.min(
          stored[accountId] ?? 0,
          fromBase(amount, fx.rateOn(accountId) ?? 1),
        ),
      })),
      categoryId,
      date: monthUtils.currentDay(),
      settings: JSON.stringify({ ...settings, repayChoice: 'savings' }),
      notes: t('Repaid with savings from {{name}}', { name }),
    });
    setIsRepaying(false);
  };

  return (
    <>
      {isChoiceDue && settings.startMonth && (
        <div
          role="group"
          aria-label={t('How to repay')}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            padding: 12,
            borderRadius: 12,
            background: gw.goldSoft,
          }}
        >
          <span style={{ fontSize: 14, fontWeight: 600 }}>
            {t(
              'Repayments start in {{month}}. Repay with savings, or start monthly payments?',
              {
                month: monthUtils.format(settings.startMonth, 'MMMM'),
              },
            )}
          </span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <EditorButton
              isPrimary
              isDisabled={repayAmount <= 0 || isRepaying}
              onPress={() => void repay()}
            >
              {t('Repay {{amount}} with savings', {
                amount: format(repayAmount, 'financial'),
              })}
            </EditorButton>
            <EditorButton onPress={() => onSave({ repayChoice: 'monthly' })}>
              <Trans>Monthly payments</Trans>
            </EditorButton>
          </div>
        </div>
      )}
      <span style={{ fontSize: 13, color: gw.muted }}>
        {kept.length > 0
          ? t('{{category}}, kept in {{accounts}}', {
              category: categoryName,
              accounts: kept.map(each => each.name).join(', '),
            })
          : categoryName}
      </span>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>
          <PrivacyFilter>
            {t('Covered by savings: {{covered}} of {{owed}}', {
              covered: format(coverage.covered, 'financial'),
              owed: format(owed, 'financial'),
            })}
          </PrivacyFilter>
        </span>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(share * 100)}
          aria-label={t('Share of the loan covered by savings')}
          style={{
            height: 8,
            borderRadius: 999,
            background: gw.tile,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${share * 100}%`,
              height: '100%',
              borderRadius: 999,
              background: gw.gold,
            }}
          />
        </div>
        {isPlanning && coverage.perMonth != null && (
          <span style={{ fontSize: 13, color: gw.muted }}>
            {coverage.perMonth === 0 ? (
              <Trans>Fully covered before repayments start.</Trans>
            ) : (
              <PrivacyFilter>
                {t(
                  'On track if you add {{amount}} a month until repayments start.',
                  {
                    amount: format(coverage.perMonth, 'financial'),
                  },
                )}
              </PrivacyFilter>
            )}
          </span>
        )}
      </div>
      <Divider />
      <Line
        label={t('Debt left after savings')}
        value={format(coverage.left, 'financial')}
        isBold
      />
      {kept.length > 0 && gap !== 0 && (
        <span style={{ fontSize: 13, color: gap > 0 ? gw.gold : gw.green }}>
          <PrivacyFilter>
            {gap > 0
              ? t(
                  '{{amount}} set aside in {{category}} is not in the account yet.',
                  {
                    amount: format(gap, 'financial'),
                    category: name,
                  },
                )
              : t(
                  'The account holds {{amount}} more than {{category}} has set aside.',
                  {
                    amount: format(-gap, 'financial'),
                    category: name,
                  },
                )}
          </PrivacyFilter>
        </span>
      )}
      {kept.length === 0 && (
        <span style={{ fontSize: 13, color: gw.muted }}>
          <Trans>
            Choose the account this money is kept in (Change) to compare it with
            what the category has set aside.
          </Trans>
        </span>
      )}
      {settings.repayChoice != null && (
        <span style={{ fontSize: 13, color: gw.muted }}>
          {settings.repayChoice === 'savings' ? (
            <Trans>You repaid part of this loan with savings.</Trans>
          ) : (
            <Trans>You chose monthly payments for this loan.</Trans>
          )}{' '}
          <button
            type="button"
            onClick={() => onSave({ repayChoice: null })}
            className={linkButtonClass}
          >
            <Trans>Choose again</Trans>
          </button>
        </span>
      )}
      {isPlanning && suggested && dueDate && !hasSuggested && (
        <button
          type="button"
          onClick={() =>
            void saveTarget(categoryId, targets, current, suggested)
          }
          className={linkButtonClass}
        >
          {t('Set a target for {{category}}: {{amount}} by {{month}}', {
            category: name,
            amount: format(suggested.amount, 'financial'),
            month: monthUtils.format(dueDate, 'MMMM yyyy'),
          })}
        </button>
      )}
      {isPlanning && hasSuggested && dueDate && (
        <span style={{ fontSize: 13, color: gw.muted }}>
          {t('{{category}} has a target to cover it by {{month}}.', {
            category: name,
            month: monthUtils.format(dueDate, 'MMMM yyyy'),
          })}
        </span>
      )}
    </>
  );
}

/** Picks the savings category for a loan, and the account it is kept in. */
function LinkSavingsPopover({
  triggerRef,
  isOpen,
  onOpenChange,
  categoryId,
  onSave,
}: {
  triggerRef: RefObject<HTMLElement | null>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  categoryId: string | null;
  onSave: (categoryId: string | null) => void;
}) {
  return (
    <GwPopover
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement="bottom end"
      width={340}
    >
      {isOpen && (
        <LinkSavingsForm
          initialCategoryId={categoryId}
          onDone={next => {
            if (next !== undefined) onSave(next);
            onOpenChange(false);
          }}
        />
      )}
    </GwPopover>
  );
}

function LinkSavingsForm({
  initialCategoryId,
  onDone,
}: {
  initialCategoryId: string | null;
  /** The chosen category (null to unlink); undefined when cancelled. */
  onDone: (categoryId?: string | null) => void;
}) {
  const { t } = useTranslation();
  const { data: categories } = useCategories();
  const { data: accounts = [] } = useAccounts();
  const prefs = useSelector(state => state.prefs.synced);
  const saveAccounts = useSaveCategoryAccounts();
  const [categoryId, setCategoryId] = useState(initialCategoryId ?? '');
  const balances = useAccountBalances(accounts.map(each => each.id));
  const types = useAccountTypes(accounts, balances);
  const keepAccounts = accounts.filter(each => {
    const type = types.get(each.id);
    return !each.closed && type != null && isKeepType(type);
  });
  const usualIds = categoryId
    ? readIds(prefs[`guapwise-category-accounts-${categoryId}`])
    : [];
  const keptId =
    usualIds.find(id => keepAccounts.some(each => each.id === id)) ?? '';
  const [accountId, setAccountId] = useState(keptId);
  const groups = (categories?.grouped ?? []).filter(group => !group.is_income);

  return (
    <form
      onSubmit={event => {
        event.preventDefault();
        if (!categoryId) return;
        // The account the money is kept in becomes one of the category's
        // usual accounts, which is where GuapWise looks for it.
        if (accountId !== keptId) {
          void saveAccounts(
            [categoryId],
            withKeptAccount(usualIds, keptId || null, accountId || null),
          );
        }
        onDone(categoryId);
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
        <Trans>Savings for this loan</Trans>
      </h3>
      <Field label={t('Category you save in')}>
        <select
          value={categoryId}
          onChange={event => {
            setCategoryId(event.target.value);
            const ids = readIds(
              prefs[`guapwise-category-accounts-${event.target.value}`],
            );
            setAccountId(
              ids.find(id => keepAccounts.some(each => each.id === id)) ?? '',
            );
          }}
          className={inputClass}
        >
          <option value="">
            <Trans>Choose a category</Trans>
          </option>
          {groups.map(group => (
            <optgroup key={group.id} label={group.name}>
              {(group.categories ?? [])
                .filter(each => !each.hidden)
                .map(each => (
                  <option key={each.id} value={each.id}>
                    {each.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </Field>
      <Field label={t('Account the money is kept in')}>
        <select
          value={accountId}
          onChange={event => setAccountId(event.target.value)}
          className={inputClass}
        >
          <option value="">
            <Trans>Not chosen</Trans>
          </option>
          {keepAccounts.map(each => (
            <option key={each.id} value={each.id}>
              {each.name}
            </option>
          ))}
        </select>
      </Field>
      <span style={{ fontSize: 12, color: gw.muted, lineHeight: 1.4 }}>
        <Trans>
          Savings and investment accounts are listed. Net worth does not change:
          the account already counts in it.
        </Trans>
      </span>
      <div style={{ display: 'flex', gap: 8 }}>
        {initialCategoryId && (
          <EditorButton onPress={() => onDone(null)}>
            <Trans>Unlink</Trans>
          </EditorButton>
        )}
        <EditorButton onPress={() => onDone()}>
          <Trans>Cancel</Trans>
        </EditorButton>
        <EditorButton type="submit" isPrimary isDisabled={!categoryId}>
          <Trans>Save</Trans>
        </EditorButton>
      </div>
    </form>
  );
}

function readIds(value: string | undefined): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

/**
 * Loans that count on a savings category, by category id: the Budget row
 * of Emergency moat says it is for the prêt d'honneur.
 */
export function useLoanLinks(): Map<string, AccountEntity> {
  const prefs = useSelector(state => state.prefs.synced);
  const { data: accounts = [] } = useAccounts();
  const links = new Map<string, AccountEntity>();
  for (const [key, value] of Object.entries(prefs)) {
    if (!key.startsWith('guapwise-loan-') || !value) continue;
    const { savingsCategoryId } = readLoanSettings(value);
    const loan = accounts.find(
      each => each.id === key.slice('guapwise-loan-'.length),
    );
    if (savingsCategoryId && loan && !loan.closed) {
      links.set(savingsCategoryId, loan);
    }
  }
  return links;
}

/** "for Prêt d'honneur" with a link mark, beside a savings category's name. */
export function LoanLinkChip({
  categoryId,
  isShort,
}: {
  categoryId: string;
  isShort?: boolean;
}) {
  const { t } = useTranslation();
  const loan = useLoanLinks().get(categoryId);
  if (!loan) return null;
  return (
    <span
      title={t('Saving to repay {{loan}}', { loan: loan.name })}
      aria-label={t('Saving to repay {{loan}}', { loan: loan.name })}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        flexShrink: 0,
        fontSize: 12,
        color: gw.lilac,
        whiteSpace: 'nowrap',
      }}
    >
      <LinkIcon />
      {!isShort && t('for {{loan}}', { loan: loan.name })}
    </span>
  );
}

function LinkIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </svg>
  );
}

const checkRow = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 14,
  color: gw.text,
  accentColor: gw.gold,
  cursor: 'pointer',
} as const;

const linkButtonClass = css({
  alignSelf: 'flex-start',
  padding: 0,
  border: 0,
  background: 'transparent',
  color: gw.gold,
  font: 'inherit',
  fontSize: 13,
  fontWeight: 600,
  textAlign: 'left',
  cursor: 'pointer',
  '&:hover': { textDecoration: 'underline' },
});
