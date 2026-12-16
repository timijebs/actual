import { useEffect, useRef, useState } from 'react';
import type { FormEvent, RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import type {
  FoundPayment,
  FoundPlan,
} from '@actual-app/core/server/schedules/guapwise-pay-in-n';
import {
  instalmentDates,
  PAY_IN_N_MAX,
  PAY_IN_N_MIN,
  splitInstalments,
} from '@actual-app/core/shared/guapwise-pay-in-n';
import type {
  PayInNEvery,
  PayInNPlanStatus,
} from '@actual-app/core/shared/guapwise-pay-in-n';
import * as monthUtils from '@actual-app/core/shared/months';
import type {
  AccountEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { useAccounts } from '#hooks/useAccounts';
import { useFormat } from '#hooks/useFormat';
import { usePayees } from '#hooks/usePayees';
import { mergeSyncedPrefs } from '#prefs/prefsSlice';
import { useDispatch } from '#redux';

import { CategorySelect } from './CategorySelect';
import { errorText } from './errorText';
import { GwPopover } from './GwPopover';
import { EditorButton, Field, inputClass } from './TargetEditor';
import { gw } from './tokens';

type PayLaterAccount = { id: string; name: string };

type PlanStatus = PayInNPlanStatus;

const NEW_ACCOUNT = '__new__';
// Brand names, the same in every language.
const PROVIDERS = ['Klarna', 'PayPal'];

function distance(status: PlanStatus, paid: number) {
  return Math.min(
    Math.abs((status.nextAmount ?? 0) - paid),
    Math.abs(status.leftAmount - paid),
  );
}

/** Banks name the charge their own way, e.g. "CB PAYPAL 23/08/26". */
function providerFromName(name: string | undefined) {
  if (!name) return '';
  return (
    PROVIDERS.find(p => name.toLowerCase().includes(p.toLowerCase())) ?? name
  );
}

function defaultCount(provider: string) {
  // PayPal's French plan is in 4; Klarna's usual one is in 3.
  return /paypal/i.test(provider) ? 4 : 3;
}

type PayInNPopoverProps = {
  /** What the pop-up points at. */
  triggerRef: RefObject<HTMLElement | null>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  placement?: 'top' | 'bottom' | 'bottom start' | 'bottom end';
  /**
   * Payments already made, oldest first: usually just the first one (synced
   * from the bank), or several for a plan already under way.
   */
  payments?: TransactionEntity[] | null;
  /** Without a synced payment: the account the instalments come from. */
  accountId?: string | null;
  onCreated?: () => void;
};

/**
 * Turns a purchase into a Pay in N plan: each instalment comes out of the
 * budget when it's paid, what's left is a debt on an off-budget "Pay later"
 * account, and every instalment still to pay is scheduled.
 */
export function PayInNPopover({
  triggerRef,
  isOpen,
  onOpenChange,
  placement = 'bottom',
  payments,
  accountId,
  onCreated,
}: PayInNPopoverProps) {
  return (
    <GwPopover
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement={placement}
      width={480}
      style={{ padding: 16 }}
    >
      {isOpen && (
        <PayInNForm
          payments={payments ?? []}
          accountId={accountId ?? null}
          onClose={() => onOpenChange(false)}
          onCreated={onCreated}
        />
      )}
    </GwPopover>
  );
}

function PayInNForm({
  payments,
  accountId,
  onClose,
  onCreated,
}: {
  payments: TransactionEntity[];
  accountId: string | null;
  onClose: () => void;
  onCreated?: () => void;
}) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const format = useFormat();
  const { data: accounts = [] } = useAccounts();
  const { data: payees = [] } = usePayees();

  const transaction = payments[0] ?? null;
  // Why these payments can't become a plan, if anything stops them.
  const transferAccountOf = (payment: TransactionEntity) =>
    payment.transfer_id
      ? accounts.find(
          a => a.id === payees.find(p => p.id === payment.payee)?.transfer_acct,
        )
      : undefined;
  const selectionProblem = payments.some(
    payment => payment.schedule || payment.notes?.includes('Pay in '),
  )
    ? t('One of these payments is already part of a plan.')
    : payments.some(payment => payment.account !== transaction?.account)
      ? t(
          'These payments come from different accounts. Pick payments from one account.',
        )
      : payments.some(
            payment =>
              payment.transfer_id && !transferAccountOf(payment)?.offbudget,
          )
        ? t(
            'Transfers between your own budget accounts cannot be instalments. Pick the payments to the provider, or to your Pay later account.',
          )
        : new Set(
              payments
                .map(payment => transferAccountOf(payment)?.id)
                .filter(Boolean),
            ).size > 1
          ? t(
              'These payments go to different Pay later accounts. Pick payments to one of them.',
            )
          : null;
  const paidAmounts = payments.map(payment => -payment.amount);
  const paidCount = payments.length;
  const minCount = Math.max(PAY_IN_N_MIN, paidCount + 1);
  // A guess at the full price: what's been paid, plus the last payment again
  // for each instalment left.
  const guessTotal = (instalments: number) =>
    paidCount === 0
      ? null
      : paidAmounts.reduce((sum, amount) => sum + amount, 0) +
        paidAmounts[paidCount - 1] * (instalments - paidCount);
  const syncedPayee = payees.find(p => p.id === transaction?.payee);
  // A transfer's payee is an account ("Pay later"), not the provider.
  const [provider, setProvider] = useState(
    syncedPayee?.transfer_acct ? '' : providerFromName(syncedPayee?.name),
  );
  const [shop, setShop] = useState('');
  const [count, setCount] = useState(() =>
    Math.max(minCount, defaultCount(syncedPayee?.name ?? '')),
  );
  const [total, setTotal] = useState(() => {
    const guess = guessTotal(
      Math.max(minCount, defaultCount(syncedPayee?.name ?? '')),
    );
    return guess != null ? format.forEdit(guess) : '';
  });
  const [every, setEvery] = useState<PayInNEvery>('month');
  const [category, setCategory] = useState(transaction?.category ?? '');
  const [bankAccount, setBankAccount] = useState(
    transaction?.account ?? accountId ?? '',
  );
  const [date, setDate] = useState(
    transaction?.date ?? monthUtils.currentDay(),
  );
  const [payLaterAccounts, setPayLaterAccounts] = useState<
    PayLaterAccount[] | null
  >(null);
  const [payLater, setPayLater] = useState(NEW_ACCOUNT);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    void send('guapwise/pay-in-n-accounts').then(list => {
      if (!isCurrent) return;
      setPayLaterAccounts(list);
      if (list.length > 0) setPayLater(list[0].id);
    });
    return () => {
      isCurrent = false;
    };
  }, []);

  // Keep the synced payment's name once the payees have loaded.
  useEffect(() => {
    if (syncedPayee && !syncedPayee.transfer_acct && !provider) {
      setProvider(providerFromName(syncedPayee.name));
    }
  }, [syncedPayee, provider]);

  // A single payment may be an instalment of a plan that already exists,
  // when the bank's charge didn't link by itself (for example it came late).
  const [openPlans, setOpenPlans] = useState<PlanStatus[]>([]);
  const canJoinPlan =
    paidCount === 1 && !transaction?.transfer_id && !selectionProblem;
  useEffect(() => {
    if (!canJoinPlan || !transaction) {
      return;
    }
    let isCurrent = true;
    const paid = -transaction.amount;
    void send('guapwise/pay-in-n-list').then(all => {
      if (!isCurrent) return;
      setOpenPlans(
        all
          .filter(status => status.plan.bankAccount === transaction.account)
          // The plans this payment fits best first: its next instalment,
          // or everything left (paid off early).
          .sort((a, b) => distance(a, paid) - distance(b, paid)),
      );
    });
    return () => {
      isCurrent = false;
    };
  }, [canJoinPlan, transaction]);

  const addToPlan = async (id: string) => {
    if (!transaction) return;
    setIsSaving(true);
    setError(null);
    try {
      await send('guapwise/pay-in-n-add-payment', {
        id,
        transactionId: transaction.id,
      });
      onCreated?.();
      onClose();
    } catch (err) {
      setError(errorText(err, t('Something went wrong')));
      setIsSaving(false);
    }
  };

  // One payment for several plans (the rest of two plans paid at once)
  const [isMany, setIsMany] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const pickedLeft = openPlans
    .filter(status => picked.includes(status.id))
    .reduce((sum, status) => sum + status.leftAmount, 0);
  const addToPlans = async () => {
    if (!transaction || picked.length === 0) return;
    setIsSaving(true);
    setError(null);
    try {
      await send('guapwise/pay-in-n-add-payment-many', {
        // In the order shown: the plans this payment fits best first
        ids: openPlans
          .filter(status => picked.includes(status.id))
          .map(status => status.id),
        transactionId: transaction.id,
      });
      onCreated?.();
      onClose();
    } catch (err) {
      setError(errorText(err, t('Something went wrong')));
      setIsSaving(false);
    }
  };

  const totalCents = format.fromEdit(total, 0) ?? 0;

  // From one payment of a plan already under way, GuapWise looks for the
  // plan's other payments: the earlier ones back to the first payment, and
  // the later instalments already paid (they can be weeks apart).
  const [found, setFound] = useState<FoundPlan | null>(null);
  const [skipped, setSkipped] = useState<number | null>(null);
  const [lookBack, setLookBack] = useState(true);
  const canFind = paidCount === 1 && !!transaction && !selectionProblem;
  useEffect(() => {
    if (!canFind || !transaction) {
      return;
    }
    let isCurrent = true;
    void send('guapwise/pay-in-n-find-payments', {
      transactionId: transaction.id,
      count,
      every,
      total: totalCents > 0 ? totalCents : null,
      lookBack,
    }).then(result => {
      if (isCurrent) {
        setFound(result);
        setSkipped(null);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [canFind, transaction, count, every, totalCents, lookBack]);
  const foundFirst = canFind ? (found?.first ?? null) : null;
  // Picked from a later payment: the provider's name is on the first one.
  const foundFirstPayee = payees.find(p => p.id === foundFirst?.payee);
  useEffect(() => {
    if (foundFirstPayee && !foundFirstPayee.transfer_acct && !provider) {
      setProvider(providerFromName(foundFirstPayee.name));
    }
  }, [foundFirstPayee, provider]);
  const pickedN = canFind ? (found?.pickedN ?? 1) : 1;
  // Only instalments found one after another count, and unticking a later
  // one leaves out the ones after it too.
  const foundPaid: FoundPayment[] = [];
  for (const item of canFind ? (found?.instalments ?? []) : []) {
    if (!item.match || (skipped != null && item.n >= skipped)) {
      break;
    }
    foundPaid.push(item.match);
  }
  const allPaid: Array<{
    id: string;
    date: string;
    amount: number;
    payLaterAccount: string | null;
  }> = foundFirst
    ? [foundFirst, ...foundPaid]
    : payments.map(payment => ({
        id: payment.id,
        date: payment.date,
        amount: -payment.amount,
        payLaterAccount: transferAccountOf(payment)?.offbudget
          ? (transferAccountOf(payment)?.id ?? null)
          : null,
      }));
  const isFullyPaid = canFind && allPaid.length >= count;
  // An old plan tracked by hand: its later payments already go to
  // "Pay later", where its debt is recorded.
  const convertedInto = accounts.find(
    a =>
      a.id ===
      allPaid.find(payment => payment.payLaterAccount)?.payLaterAccount,
  );
  const isConversion = !!convertedInto;
  const firstDate = allPaid[0]?.date ?? date;

  let schedule: Array<{ date: string; amount: number }> = [];
  let scheduleError: string | null = null;
  try {
    if (totalCents > 0 && !isFullyPaid) {
      const amounts = splitInstalments(
        totalCents,
        count,
        allPaid.map(p => p.amount),
      );
      const dates = instalmentDates(firstDate, count, every);
      schedule = amounts.map((amount, i) => ({ amount, date: dates[i] }));
    }
  } catch {
    scheduleError =
      paidCount > 1
        ? t('The payments made must be less than the full price.')
        : t('The first payment must be less than the total.');
  }

  const bankAccounts = accounts.filter(
    (a: AccountEntity) =>
      !a.closed && !a.offbudget && !payLaterAccounts?.some(p => p.id === a.id),
  );

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const problem = selectionProblem
      ? selectionProblem
      : !shop.trim()
        ? t('Enter the shop.')
        : !provider.trim()
          ? t('Enter who you pay (Klarna, PayPal…).')
          : totalCents <= 0
            ? t('Enter the full price.')
            : !category && !isConversion
              ? t('Pick the category the payments come out of.')
              : isFullyPaid
                ? t('Every instalment of this plan is already paid.')
                : scheduleError;
    if (problem) {
      setError(problem);
      return;
    }
    if (!transaction && !bankAccount) {
      return setError(t('Pick the account you pay from.'));
    }
    setIsSaving(true);
    setError(null);
    try {
      await send('guapwise/pay-in-n-create', {
        transactionIds: allPaid.map(payment => payment.id),
        bankAccount: transaction ? null : bankAccount,
        date: transaction ? null : date,
        shop,
        provider,
        total: totalCents,
        count,
        every,
        category: category || null,
        payLaterAccount: payLater === NEW_ACCOUNT ? null : payLater,
      });
      // A new "Pay later" account gets its type saved on the server side.
      dispatch(mergeSyncedPrefs(await send('preferences/get')));
      onCreated?.();
      onClose();
    } catch (err) {
      setError(errorText(err, t('Something went wrong')));
      setIsSaving(false);
    }
  };

  return (
    <form
      onSubmit={event => void onSubmit(event)}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <div>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
          <Trans>Pay in N</Trans>
        </h3>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: gw.muted }}>
          {isConversion ? (
            <Trans>
              This plan's payments already go to{' '}
              {{ account: convertedInto?.name ?? '' }}, where the debt is
              recorded. They stay as they are and become the first instalments,
              and only what's left is scheduled. Nothing new is added to your
              budget or your debt.
            </Trans>
          ) : allPaid.length > 1 && canFind ? (
            <Trans>
              GuapWise found this plan's other payments. They become the first
              instalments. Each instalment comes out of your budget when you pay
              it, and what's left shows as debt on your Pay later account.
            </Trans>
          ) : paidCount > 1 ? (
            <Trans count={paidCount}>
              These {{ count: paidCount }} payments become the first
              instalments. Each instalment comes out of your budget when you pay
              it, and what's left shows as debt on your Pay later account.
            </Trans>
          ) : transaction ? (
            <Trans>
              This payment becomes the first instalment. Each instalment comes
              out of your budget when you pay it, and what's left shows as debt
              on your Pay later account.
            </Trans>
          ) : (
            <Trans>
              Each instalment comes out of your budget when you pay it, and
              what's left shows as debt on your Pay later account.
            </Trans>
          )}
        </p>
      </div>
      {openPlans.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>
            <Trans>Part of a plan you already have?</Trans>
          </span>
          {isMany &&
            openPlans.map(status => (
              <label
                key={status.id}
                className={css({
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 12px',
                  borderRadius: 10,
                  border: `1px solid ${picked.includes(status.id) ? gw.gold : gw.line}`,
                  background: gw.surfaceRaised,
                  color: gw.text,
                  fontSize: 13,
                  cursor: 'pointer',
                })}
              >
                <input
                  type="checkbox"
                  checked={picked.includes(status.id)}
                  onChange={event =>
                    setPicked(list =>
                      event.target.checked
                        ? [...list, status.id]
                        : list.filter(id => id !== status.id),
                    )
                  }
                  style={{ accentColor: gw.gold }}
                />
                <span style={{ flex: 1 }}>
                  <Trans>
                    {{ shop: status.plan.shop }} ({{ paid: status.paidCount }}{' '}
                    of {{ count: status.plan.count }} paid)
                  </Trans>
                </span>
                <span style={{ color: gw.muted, whiteSpace: 'nowrap' }}>
                  {t('{{amount}} left', {
                    amount: format(status.leftAmount, 'financial'),
                  })}
                </span>
              </label>
            ))}
          {isMany && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <span style={{ fontSize: 13, color: gw.muted }}>
                {transaction && picked.length > 1
                  ? t('{{paid}} paid, {{left}} left on these plans', {
                      paid: format(-transaction.amount, 'financial'),
                      left: format(pickedLeft, 'financial'),
                    })
                  : t('Tick every plan this payment pays.')}
              </span>
              <EditorButton
                isPrimary
                isDisabled={isSaving || picked.length < 2}
                onPress={() => void addToPlans()}
              >
                <Trans>Split across plans</Trans>
              </EditorButton>
            </div>
          )}
          {!isMany &&
            openPlans.map(status => (
              <button
                key={status.id}
                type="button"
                disabled={isSaving}
                onClick={() => void addToPlan(status.id)}
                className={css({
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '8px 12px',
                  borderRadius: 10,
                  border: `1px solid ${gw.line}`,
                  background: gw.surfaceRaised,
                  color: gw.text,
                  font: 'inherit',
                  fontSize: 13,
                  cursor: 'pointer',
                  textAlign: 'left',
                  '&:hover': { borderColor: gw.gold },
                })}
              >
                <span>
                  {transaction &&
                  -transaction.amount + status.plan.count >=
                    status.leftAmount ? (
                    <Trans>
                      Pay off {{ shop: status.plan.shop }} (
                      {{ paid: status.paidCount }} of{' '}
                      {{ count: status.plan.count }} paid)
                    </Trans>
                  ) : (
                    <Trans>
                      Add to {{ shop: status.plan.shop }} (
                      {{ paid: status.paidCount }} of{' '}
                      {{ count: status.plan.count }} paid)
                    </Trans>
                  )}
                </span>
                <span style={{ color: gw.muted, whiteSpace: 'nowrap' }}>
                  {status.nextAmount != null && status.nextDate
                    ? t('Next {{amount}} on {{date}}', {
                        amount: format(status.nextAmount, 'financial'),
                        date: monthUtils.format(status.nextDate, 'd MMM'),
                      })
                    : null}
                </span>
              </button>
            ))}
          {openPlans.length > 1 && (
            <button
              type="button"
              onClick={() => {
                setIsMany(value => !value);
                setPicked([]);
              }}
              className={css({
                alignSelf: 'flex-start',
                border: 'none',
                background: 'none',
                padding: 0,
                color: gw.gold,
                font: 'inherit',
                fontSize: 13,
                cursor: 'pointer',
              })}
            >
              {isMany ? (
                <Trans>It pays one plan</Trans>
              ) : (
                <Trans>It pays more than one plan</Trans>
              )}
            </button>
          )}
          <span style={{ fontSize: 13, color: gw.muted }}>
            <Trans>Or start a new plan:</Trans>
          </span>
        </div>
      )}
      <div style={rowStyle}>
        <Field label={t('Shop')}>
          <input
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just opened this form
            autoFocus
            value={shop}
            placeholder={t('e.g. Zalando')}
            onChange={event => setShop(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label={t('Paid with')}>
          <input
            list="gw-pay-in-n-providers"
            value={provider}
            placeholder={t('e.g. Klarna')}
            onChange={event => setProvider(event.target.value)}
            className={inputClass}
          />
          <datalist id="gw-pay-in-n-providers">
            {PROVIDERS.map(name => (
              <option key={name} value={name} />
            ))}
            {payees
              .filter(
                p =>
                  !p.transfer_acct &&
                  /klarna|paypal|alma|scalapay|oney/i.test(p.name),
              )
              .map(p => (
                <option key={p.id} value={p.name} />
              ))}
          </datalist>
        </Field>
      </div>
      <div style={rowStyle}>
        <Field label={t('Full price')}>
          <input
            inputMode="decimal"
            value={total}
            onChange={event => setTotal(event.target.value)}
            className={inputClass}
            style={{ textAlign: 'right' }}
          />
        </Field>
        <Field label={t('Instalments')}>
          <select
            value={count}
            onChange={event => {
              const next = Number(event.target.value);
              // A total guessed from the payments made follows the count.
              const guess = guessTotal(next);
              if (guess != null && totalCents === guessTotal(count)) {
                setTotal(format.forEdit(guess));
              }
              setCount(next);
            }}
            className={inputClass}
          >
            {Array.from(
              { length: PAY_IN_N_MAX - minCount + 1 },
              (_, i) => i + minCount,
            ).map(n => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div style={rowStyle}>
        <Field label={t('Every')}>
          <select
            value={every}
            onChange={event => setEvery(event.target.value as PayInNEvery)}
            className={inputClass}
          >
            <option value="month">
              <Trans>Month</Trans>
            </option>
            <option value="2-weeks">
              <Trans>2 weeks</Trans>
            </option>
            <option value="30-days">
              <Trans>30 days</Trans>
            </option>
          </select>
        </Field>
        {transaction ? (
          <Field label={t('Pay later account')}>
            <PayLaterSelect
              accounts={payLaterAccounts}
              value={payLater}
              onChange={setPayLater}
              fixed={convertedInto}
            />
          </Field>
        ) : (
          <Field label={t('First payment')}>
            <input
              type="date"
              value={date}
              onChange={event => setDate(event.target.value)}
              className={inputClass}
            />
          </Field>
        )}
      </div>
      {!transaction && (
        <div style={rowStyle}>
          <Field label={t('Paid from')}>
            <select
              value={bankAccount}
              onChange={event => setBankAccount(event.target.value)}
              className={inputClass}
            >
              <option value="">
                <Trans>Pick an account</Trans>
              </option>
              {bankAccounts.map(a => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Pay later account')}>
            <PayLaterSelect
              accounts={payLaterAccounts}
              value={payLater}
              onChange={setPayLater}
            />
          </Field>
        </div>
      )}
      <Field label={t('Category for each payment')}>
        <CategorySelect value={category} onChange={setCategory} />
      </Field>

      {schedule.length > 0 && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            padding: '10px 12px',
            borderRadius: 10,
            background: gw.surfaceRaised,
            fontSize: 13,
          }}
        >
          {schedule.map((row, i) => (
            <div
              key={row.date}
              style={{ display: 'flex', justifyContent: 'space-between' }}
            >
              <span
                style={{
                  color: gw.muted,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {i < allPaid.length && !!foundFirst && i + 1 !== pickedN && (
                  <input
                    type="checkbox"
                    checked
                    aria-label={t('Count this payment as instalment {{n}}', {
                      n: i + 1,
                    })}
                    onChange={() =>
                      // An earlier payment left out: the picked one is the
                      // first. A later one: it and the ones after it.
                      i + 1 < pickedN ? setLookBack(false) : setSkipped(i + 1)
                    }
                  />
                )}
                {i >= allPaid.length &&
                  canFind &&
                  found?.instalments.some(
                    item => item.n === i + 1 && item.match,
                  ) && (
                    <input
                      type="checkbox"
                      checked={false}
                      aria-label={t('Count this payment as instalment {{n}}', {
                        n: i + 1,
                      })}
                      onChange={() => setSkipped(null)}
                    />
                  )}
                {i < allPaid.length && (!foundFirst || i + 1 === pickedN)
                  ? t('{{date}} (already paid)', {
                      date: monthUtils.format(allPaid[i].date, 'd MMM yyyy'),
                    })
                  : i < allPaid.length
                    ? t('{{date}} (found, already paid)', {
                        date: monthUtils.format(allPaid[i].date, 'd MMM yyyy'),
                      })
                    : monthUtils.format(row.date, 'd MMM yyyy')}
              </span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                {format(row.amount, 'financial')}
              </span>
            </div>
          ))}
        </div>
      )}

      {(selectionProblem ?? error ?? scheduleError) && (
        <p style={{ margin: 0, color: gw.red, fontSize: 14 }}>
          {selectionProblem ?? error ?? scheduleError}
        </p>
      )}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <div style={{ display: 'flex', gap: 8, width: 240 }}>
          <EditorButton onPress={onClose}>
            <Trans>Cancel</Trans>
          </EditorButton>
          <EditorButton
            isPrimary
            type="submit"
            isDisabled={isSaving || !!selectionProblem}
          >
            <Trans>Create plan</Trans>
          </EditorButton>
        </div>
      </div>
    </form>
  );
}

function PayLaterSelect({
  accounts,
  value,
  onChange,
  fixed,
}: {
  accounts: PayLaterAccount[] | null;
  value: string;
  onChange: (value: string) => void;
  /** An old plan stays on the account its payments already go to. */
  fixed?: PayLaterAccount;
}) {
  if (fixed) {
    return (
      <select value={fixed.id} disabled className={inputClass}>
        <option value={fixed.id}>{fixed.name}</option>
      </select>
    );
  }
  return (
    <select
      value={value}
      onChange={event => onChange(event.target.value)}
      className={inputClass}
    >
      {(accounts ?? []).map(a => (
        <option key={a.id} value={a.id}>
          {a.name}
        </option>
      ))}
      <option value={NEW_ACCOUNT}>
        <Trans>New "Pay later" account</Trans>
      </option>
    </select>
  );
}

/**
 * The "Plans" button on a Pay later account: every open plan, with buttons
 * to pay the next instalment now or pay off the rest.
 */
export function PayInNPlansButton({ account }: { account: AccountEntity }) {
  const { t } = useTranslation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const plans = usePayInNPlans({ payLaterAccount: account.id }, isOpen);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(true)}
        className={smallButtonClass}
      >
        {plans == null
          ? t('Plans')
          : t('Plans ({{count}})', { count: plans.list.length })}
      </button>
      <GwPopover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="bottom start"
        width={460}
        style={{ padding: 16 }}
      >
        <PlansList plans={plans} />
      </GwPopover>
    </>
  );
}

/**
 * GuapWise: one plan, from its instalment in a register: what's left, and
 * buttons to pay the next instalment now or pay off the rest.
 */
export function PayInNPlanPopover({
  id,
  triggerRef,
  isOpen,
  onOpenChange,
}: {
  id: string;
  triggerRef: RefObject<HTMLElement | null>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}) {
  return (
    <GwPopover
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement="bottom start"
      width={460}
      style={{ padding: 16 }}
    >
      {isOpen && <OnePlan id={id} />}
    </GwPopover>
  );
}

function OnePlan({ id }: { id: string }) {
  const plans = usePayInNPlans({ id }, true);
  return <PlansList plans={plans} />;
}

function usePayInNPlans(
  only: { id?: string; payLaterAccount?: string },
  isOpen: boolean,
) {
  const [list, setList] = useState<PlanStatus[] | null>(null);
  const [version, setVersion] = useState(0);
  const { id, payLaterAccount } = only;
  useEffect(() => {
    let isCurrent = true;
    void send('guapwise/pay-in-n-list').then(all => {
      if (isCurrent) {
        setList(
          all.filter(
            p =>
              (id == null || p.id === id) &&
              (payLaterAccount == null ||
                p.plan.payLaterAccount === payLaterAccount),
          ),
        );
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [id, payLaterAccount, isOpen, version]);
  return list == null ? null : { list, reload: () => setVersion(v => v + 1) };
}

function PlansList({ plans }: { plans: ReturnType<typeof usePayInNPlans> }) {
  const { t } = useTranslation();
  const format = useFormat();
  const { data: accounts = [] } = useAccounts();
  const [busy, setBusy] = useState<string | null>(null);

  if (plans == null) {
    return (
      <p style={{ margin: 0, color: gw.muted }}>
        <Trans>Loading…</Trans>
      </p>
    );
  }

  const run = async (
    id: string,
    name: 'guapwise/pay-in-n-pay-next' | 'guapwise/pay-in-n-pay-off',
  ) => {
    setBusy(id);
    try {
      await send(name, { id });
    } finally {
      setBusy(null);
      plans.reload();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
        <Trans>Pay in N plans</Trans>
      </h3>
      {plans.list.length === 0 && (
        <p style={{ margin: 0, color: gw.muted, fontSize: 14 }}>
          <Trans>
            No open plans. Select a payment in a bank account and pick Pay in N
            to start one.
          </Trans>
        </p>
      )}
      {plans.list.map(status => {
        const bank = accounts.find(a => a.id === status.plan.bankAccount);
        return (
          <div
            key={status.id}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              padding: 12,
              borderRadius: 12,
              background: gw.surfaceRaised,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 600 }}>
                {status.plan.shop}
                <span style={{ color: gw.muted, fontWeight: 400 }}>
                  {' · '}
                  {status.plan.provider}
                </span>
              </span>
              <span style={{ color: gw.muted, fontSize: 13 }}>
                {t('{{paid}} of {{count}} paid', {
                  paid: status.paidCount,
                  count: status.plan.count,
                })}
              </span>
            </div>
            <ProgressBar
              value={status.paidAmount / Math.max(1, status.plan.total)}
            />
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 13,
                color: gw.muted,
              }}
            >
              <span>
                {t('{{amount}} left', {
                  amount: format(status.leftAmount, 'financial'),
                })}
              </span>
              {status.nextDate != null && status.nextAmount != null && (
                <span>
                  {t('Next: {{amount}} on {{date}}', {
                    amount: format(status.nextAmount, 'financial'),
                    date: monthUtils.format(status.nextDate, 'd MMM'),
                  })}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <EditorButton
                isDisabled={busy === status.id}
                onPress={() =>
                  void run(status.id, 'guapwise/pay-in-n-pay-next')
                }
              >
                <Trans>Pay next now</Trans>
              </EditorButton>
              <EditorButton
                isPrimary
                isDisabled={busy === status.id}
                onPress={() => void run(status.id, 'guapwise/pay-in-n-pay-off')}
              >
                <Trans>Pay off the rest</Trans>
              </EditorButton>
            </div>
            {bank && (
              <span style={{ fontSize: 12, color: gw.muted }}>
                {t('Paid from {{account}}', { account: bank.name })}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ProgressBar({ value }: { value: number }) {
  return (
    <div
      style={{
        height: 6,
        borderRadius: 3,
        background: gw.zero,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%`,
          height: '100%',
          borderRadius: 3,
          background: gw.green,
        }}
      />
    </div>
  );
}

const rowStyle = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: 12,
} as const;

const smallButtonClass = css({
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
