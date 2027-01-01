import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import {
  nextTargetAfter,
  targetForMonth,
} from '@actual-app/core/shared/guapwise-targets';
import * as monthUtils from '@actual-app/core/shared/months';
import type { CategoryEntity } from '@actual-app/core/types/models';
import type { TransObjectLiteral } from '@actual-app/core/types/util';
import { css } from '@emotion/css';

import { useBudgetActions } from '#budget';
import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useAccounts } from '#hooks/useAccounts';
import { useFormat } from '#hooks/useFormat';
import { useNotes } from '#hooks/useNotes';
import { usePayeesById } from '#hooks/usePayees';
import { envelopeBudget } from '#spreadsheet/bindings';

import { FooterButton, TransactionsSheet } from './ActivityPopover';
import { AutoAssignList, useAutoAssignPreview } from './AutoAssign';
import { CategoryAccountsCard } from './CategoryAccounts';
import { GwPopover } from './GwPopover';
import { IconTile } from './IconTile';
import { NoteEditor } from './NoteEditor';
import { CategoryRing } from './phone/ui';
import { availablePill, CheckIcon, spentText, sumAmounts } from './PlanTable';
import { describeCategory, splitEmoji } from './planUtils';
import type { CategoryNumbers } from './planUtils';
import { monthlySpendingAverage } from './reflect/reflectData';
import { useCategoryMonths, useEarliestMonth } from './reflect/useReflectData';
import {
  BoltIcon,
  BothMonthsToggle,
  Card,
  Divider,
  FillsNote,
  Line,
} from './SideCards';
import {
  describeTarget,
  describeTargetMode,
  TargetEditor,
} from './TargetEditor';
import { gw, scrollAreaClass } from './tokens';
import { usePayInNMonth } from './usePayInNMonth';
import { useSnoozed } from './useSnoozed';
import { evaluateFor, useTarget, useTargets } from './useTarget';
import { useUnassigned } from './useUnassigned';
import { useUpcoming } from './useUpcoming';
import type { Upcoming } from './useUpcoming';

type CategoryPaneProps = {
  category: CategoryEntity;
  month: string;
  /** Two-month view: both months, to Quick fill them together. */
  months?: string[];
  isBothMonths?: boolean;
  onToggleBothMonths?: () => void;
  /** Shows the month's cards again. */
  onClose?: () => void;
};

/**
 * The right-hand pane for one selected category: its balance, its target,
 * Quick fill just for it, and notes.
 */
export function CategoryPane({
  category,
  month,
  months = [month],
  isBothMonths = false,
  onToggleBothMonths,
  onClose,
}: CategoryPaneProps) {
  const { t } = useTranslation();
  // With both months on, Quick fill counts and fills both, in order.
  const fillMonths = isBothMonths && months.length > 1 ? months : [month];
  const preview = useAutoAssignPreview(month, [category.id], fillMonths);
  const { label } = splitEmoji(category.name);

  return (
    <aside
      className={scrollAreaClass}
      aria-label={t('{{name}} details', { name: label })}
      style={{
        // Fills the pane column in PlanPage, below the Unassigned card.
        flex: 1,
        minHeight: 0,
        borderRadius: 20,
        // The pane scrolls on its own.
        overflowY: 'auto',
        paddingBottom: 24,
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
      }}
    >
      <PaneHeader category={category} month={month} onClose={onClose} />
      <Description category={category} />
      <BalanceCard category={category} month={month} />
      <TargetCard category={category} month={month} label={label} />
      <CategoryAccountsCard category={category} month={month} />
      <Card
        title={t('Quick fill')}
        icon={<BoltIcon />}
        tone="quick"
        action={
          months.length > 1 && onToggleBothMonths ? (
            <BothMonthsToggle
              isOn={isBothMonths}
              onToggle={onToggleBothMonths}
            />
          ) : undefined
        }
      >
        {fillMonths.length > 1 && <FillsNote months={fillMonths} />}
        <AutoAssignList
          month={month}
          months={fillMonths}
          preview={preview}
          selected={[category.id]}
        />
      </Card>
      <NotesCard
        id={monthNoteId(category.id, month)}
        modalName={t('{{name}}: {{month}} note', {
          name: category.name,
          month: monthUtils.format(month, 'MMMM yyyy'),
        })}
        title={t('{{name}} · {{month}} note', {
          name: label,
          month: monthUtils.format(month, 'MMMM'),
        })}
        emptyText={t('Nothing noted for this month.')}
      />
    </aside>
  );
}

/** The category's ring and name, and a way back to the month. */
function PaneHeader({
  category,
  month,
  onClose,
}: {
  category: CategoryEntity;
  month: string;
  onClose?: () => void;
}) {
  const { t } = useTranslation();
  const { emoji, label } = splitEmoji(category.name);
  const upcoming = useUpcoming(month).get(category.id) ?? [];
  const { status, progress, isSpent } = describeCategory({
    ...useNumbers(category.id, month),
    bills: sumAmounts(upcoming),
  });
  return (
    <header
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '4px 0 0 4px',
      }}
    >
      <CategoryRing
        size={48}
        emoji={emoji}
        label={label}
        status={isSpent ? 'funded' : status}
        progress={progress}
      />
      <h2
        style={{
          flex: 1,
          minWidth: 0,
          margin: 0,
          fontSize: 20,
          fontWeight: 700,
          lineHeight: 1.2,
          letterSpacing: '-0.01em',
          overflowWrap: 'anywhere',
          color: gw.text,
        }}
      >
        {label}
      </h2>
      {onClose && (
        <IconTile
          icon="close"
          label={t('Back to the month')}
          onClick={onClose}
        />
      )}
    </header>
  );
}

/** A category's numbers this month, with its target worked out as the Budget does. */
function useNumbers(categoryId: string, month: string): CategoryNumbers {
  const budgeted =
    useEnvelopeSheetValue(envelopeBudget.catBudgeted(categoryId)) ?? 0;
  const spent =
    useEnvelopeSheetValue(envelopeBudget.catSumAmount(categoryId)) ?? 0;
  const balance =
    useEnvelopeSheetValue(envelopeBudget.catBalance(categoryId)) ?? 0;
  const snooze = useSnoozed(month);
  const target = useTarget(categoryId, month);
  const isSnoozed = snooze.ids.includes(categoryId);
  const payInN = usePayInNMonth(month).byCategory.get(categoryId)?.month ?? 0;
  return {
    budgeted,
    spent,
    balance,
    target: evaluateFor(target, month, {
      budgeted,
      spent,
      balance,
      isSnoozed,
      payInN,
    }),
    isSnoozed,
  };
}

function BalanceCard({
  category,
  month,
}: {
  category: CategoryEntity;
  month: string;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const numbers = useNumbers(category.id, month);
  const { budgeted, spent, balance } = numbers;
  const upcoming = useUpcoming(month).get(category.id) ?? [];
  const upcomingTotal = sumAmounts(upcoming);
  const { status, snoozed, need, forBills } = describeCategory({
    ...numbers,
    bills: upcomingTotal,
  });
  const applyBudgetAction = useBudgetActions();
  // The same pill as the category's row in the Budget.
  const pill = availablePill({
    status,
    balance,
    hasTarget: numbers.target != null,
    snoozed,
    upcomingTotal,
  });
  const carried = balance - budgeted - spent;

  return (
    <Card
      title={t('Available now')}
      action={
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            height: 28,
            padding: '0 10px',
            borderRadius: 10,
            background: pill.colours[0],
            color: pill.colours[1],
            fontSize: 14,
            fontWeight: 600,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {pill.icon}
          <PrivacyFilter>{format(balance, 'financial')}</PrivacyFilter>
        </span>
      }
    >
      <Line label={t('Carried over')} value={format(carried, 'financial')} />
      <Line
        label={t('Assigned this month')}
        value={format(budgeted, 'financial')}
      />
      <Line label={t('Spent')} value={spentText(format, spent)} />
      <SpendingAverage categoryId={category.id} month={month} />
      {upcoming.length > 0 && (
        <UpcomingBox
          category={category}
          items={upcoming}
          total={upcomingTotal}
          balance={balance}
          onCover={
            forBills
              ? () =>
                  applyBudgetAction.mutate({
                    month,
                    type: 'budget-amount',
                    args: { category: category.id, amount: budgeted + need },
                  })
              : undefined
          }
          coverAmount={need}
        />
      )}
    </Card>
  );
}

/**
 * What the category usually spends a month, over the last 3 and 12 full
 * months: a help when setting a target.
 */
export function SpendingAverage({
  categoryId,
  month,
}: {
  categoryId: string;
  month: string;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const earliestMonth = useEarliestMonth();
  const rows = useCategoryMonths(
    categoryId,
    monthUtils.subMonths(month, 12),
    monthUtils.subMonths(month, 1),
  );
  if (!rows) return null;
  // Full months the budget has before this one
  const history = Math.max(
    0,
    monthUtils.differenceInCalendarMonths(month, earliestMonth),
  );
  const short = Math.min(3, history);
  const long = Math.min(12, history);
  const shortAverage = monthlySpendingAverage(rows, month, 3, earliestMonth);
  const longAverage = monthlySpendingAverage(rows, month, 12, earliestMonth);
  if (shortAverage == null || longAverage == null) return null;
  const money = (value: number) => format(value, 'financial');

  return (
    <span style={{ fontSize: 13, color: gw.muted, lineHeight: 1.4 }}>
      <PrivacyFilter>
        {long > short
          ? t(
              'Spent on average: {{short}} a month (last {{shortCount}} months), {{long}} (last {{longCount}})',
              {
                short: money(shortAverage),
                shortCount: short,
                long: money(longAverage),
                longCount: long,
              },
            )
          : short === 1
            ? t('Spent last month: {{amount}}', { amount: money(shortAverage) })
            : t(
                'Spent on average: {{amount}} a month (last {{count}} months)',
                {
                  amount: money(shortAverage),
                  count: short,
                },
              )}
      </PrivacyFilter>
    </span>
  );
}

export function TargetCard({
  category,
  month,
  label,
}: {
  category: CategoryEntity;
  month: string;
  label: string;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const applyBudgetAction = useBudgetActions();
  const snooze = useSnoozed(month);
  const numbers = useNumbers(category.id, month);
  const targets = useTargets(category.id);
  const target = targetForMonth(targets, month);
  // A target that only starts in a later month
  const upcoming =
    target == null
      ? (targets.find(each => (each.from ?? '') > month) ?? null)
      : null;
  const later = target ? nextTargetAfter(targets, target) : null;
  const [isEditing, setIsEditing] = useState(false);
  const result = numbers.target;
  const isSnoozed = snooze.ids.includes(category.id);
  const need = result?.need ?? 0;
  const isMet = result != null && (need === 0 || isSnoozed);
  // Assign never pushes Unassigned below zero: with less than the target asks
  // for, it puts in just what is there.
  const unassigned = useUnassigned() ?? 0;
  const give = Math.min(need, Math.max(0, unassigned));

  return (
    <Card title={t('Target')} guide="target-card">
      {isEditing && (
        <TargetEditor
          categoryId={category.id}
          month={month}
          targets={targets}
          target={target ?? upcoming}
          onDone={() => setIsEditing(false)}
        />
      )}
      {!isEditing && !target && !upcoming && (
        <>
          <p style={{ margin: 0, fontWeight: 600, fontSize: 15 }}>
            {t('What should {{name}} hold?', { name: label })}
          </p>
          <p style={{ margin: 0, color: gw.muted, fontSize: 14 }}>
            <Trans>
              Give it a target and GuapWise works out what to put in each month
              to stay on track.
            </Trans>
          </p>
          <PaneButton
            onPress={() => setIsEditing(true)}
            isPrimary
            guide="target-button"
          >
            <Trans>Create target</Trans>
          </PaneButton>
        </>
      )}
      {!isEditing && !target && upcoming && (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>
              <PrivacyFilter>
                {describeTarget(t, format, upcoming)}
              </PrivacyFilter>
            </span>
            <span style={{ fontSize: 13, color: gw.muted }}>
              {describeTargetMode(t, upcoming)}
            </span>
          </div>
          <Banner tone="quiet">
            {t('This target starts in {{month}}. Until then there is none.', {
              month: monthUtils.format(upcoming.from ?? month, 'MMMM yyyy'),
            })}
          </Banner>
          <PaneButton onPress={() => setIsEditing(true)}>
            <Trans>Edit target</Trans>
          </PaneButton>
        </>
      )}
      {!isEditing && target && result && (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>
              <PrivacyFilter>{describeTarget(t, format, target)}</PrivacyFilter>
            </span>
            <span style={{ fontSize: 13, color: gw.muted }}>
              {describeTargetMode(t, target)}
            </span>
            {(target.from || later) && (
              <span style={{ fontSize: 13, color: gw.muted }}>
                {target.from && later?.from
                  ? t('From {{from}} to {{to}}', {
                      from: monthUtils.format(target.from, 'MMM yyyy'),
                      to: monthUtils.format(
                        monthUtils.subMonths(later.from, 1),
                        'MMM yyyy',
                      ),
                    })
                  : target.from
                    ? t('From {{from}}', {
                        from: monthUtils.format(target.from, 'MMM yyyy'),
                      })
                    : later?.from
                      ? t('Until {{to}}', {
                          to: monthUtils.format(
                            monthUtils.subMonths(later.from, 1),
                            'MMM yyyy',
                          ),
                        })
                      : null}
              </span>
            )}
            {later?.from && (
              <span style={{ fontSize: 13, color: gw.muted }}>
                <PrivacyFilter>
                  {t('Then from {{month}}: {{target}}', {
                    month: monthUtils.format(later.from, 'MMM yyyy'),
                    target: describeTarget(t, format, later),
                  })}
                </PrivacyFilter>
              </span>
            )}
          </div>
          <Divider />
          <div style={{ display: 'grid', placeItems: 'center', padding: 8 }}>
            <ProgressRing
              progress={
                result.isBalance || !isMet || result.overdue
                  ? result.progress
                  : 100
              }
            />
          </div>
          {isSnoozed ? (
            <Banner tone="quiet">
              <Trans>Paused for this month</Trans>
            </Banner>
          ) : result.eventually ? (
            <Banner tone="quiet">
              <PrivacyFilter>
                <span>
                  <Trans>
                    {
                      {
                        amount: format(result.eventually, 'financial'),
                      } as TransObjectLiteral
                    }{' '}
                    needed eventually. Nothing is asked for each month, so add
                    money whenever you can.
                  </Trans>
                </span>
              </PrivacyFilter>
            </Banner>
          ) : result.overdue ? (
            <Banner tone="quiet">
              {t(
                'This target was due by {{date}}. Edit it to set a new date, or delete it.',
                { date: monthUtils.format(result.overdue, 'd MMM yyyy') },
              )}
            </Banner>
          ) : isMet ? (
            <Banner tone="good">
              <Trans>Target reached</Trans>
            </Banner>
          ) : (
            <Banner tone="need">
              <PrivacyFilter>
                <span>
                  <Trans>
                    Put{' '}
                    <span className={amountChipClass}>
                      {
                        {
                          amount: format(need, 'financial'),
                        } as TransObjectLiteral
                      }
                    </span>{' '}
                    toward this target this month
                  </Trans>
                </span>
              </PrivacyFilter>
              {give > 0 && (
                <PaneButton
                  isPrimary
                  onPress={() =>
                    applyBudgetAction.mutate({
                      month,
                      type: 'budget-amount',
                      args: {
                        category: category.id,
                        amount: numbers.budgeted + give,
                      },
                    })
                  }
                >
                  {give < need ? (
                    <PrivacyFilter>
                      {t('Assign only {{amount}} (all that is unassigned)', {
                        amount: format(give, 'financial'),
                      })}
                    </PrivacyFilter>
                  ) : (
                    <Trans>Assign</Trans>
                  )}
                </PaneButton>
              )}
            </Banner>
          )}
          {result.isBalance && (
            <>
              <Line
                label={t('Target balance')}
                value={format(target.amount, 'financial')}
              />
              <Line
                label={t('Saved so far')}
                value={format(Math.max(0, numbers.balance), 'financial')}
              />
            </>
          )}
          {result.eventually == null && (
            <>
              <Line
                label={t('Needed this month')}
                value={format(result.amount, 'financial')}
              />
              {(result.extra ?? 0) > 0 && (
                <Line
                  label={t('Of which Pay in N instalments')}
                  value={format(result.extra ?? 0, 'financial')}
                />
              )}
              <Line
                label={t('Put in so far')}
                value={format(
                  Math.min(result.funded, result.amount),
                  'financial',
                )}
              />
            </>
          )}
          <Divider />
          <Line
            label={t('To go')}
            value={format(result.eventually ?? need, 'financial')}
            isBold
          />
          <PaneButton onPress={() => setIsEditing(true)} guide="target-button">
            <Trans>Edit target</Trans>
          </PaneButton>
          <label
            data-guide="pause-target"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              fontSize: 14,
              color: gw.muted,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              role="switch"
              aria-checked={isSnoozed}
              checked={isSnoozed}
              onChange={() => snooze.toggle(category.id)}
              className={css({
                appearance: 'none',
                position: 'relative',
                width: 38,
                height: 22,
                margin: 0,
                borderRadius: 999,
                background: isSnoozed ? gw.lilac : gw.tile,
                cursor: 'pointer',
                transition: 'background 150ms',
                '&::after': {
                  content: '""',
                  position: 'absolute',
                  top: 3,
                  left: isSnoozed ? 19 : 3,
                  width: 16,
                  height: 16,
                  borderRadius: 999,
                  background: gw.white,
                  transition: 'left 150ms',
                },
                '&:focus-visible': {
                  outline: `2px solid ${gw.lilac}`,
                  outlineOffset: 2,
                },
              })}
            />
            <Trans>Pause this target for this month</Trans>
          </label>
        </>
      )}
    </Card>
  );
}

/**
 * The category's lasting description (its YNAB note), shown quietly under
 * its name. A click edits it.
 */
export function Description({ category }: { category: CategoryEntity }) {
  const { t } = useTranslation();
  const description = useNotes(category.id);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isEditing, setIsEditing] = useState(false);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        title={t('Edit description')}
        onClick={() => setIsEditing(true)}
        className={css({
          padding: '0 6px',
          border: 0,
          background: 'transparent',
          color: gw.muted,
          font: 'inherit',
          fontSize: 14,
          textAlign: 'left',
          whiteSpace: 'pre-wrap',
          cursor: 'pointer',
          opacity: description ? 1 : 0.7,
          '&:hover': { color: gw.text, opacity: 1 },
        })}
      >
        {description || t('Add a description')}
      </button>
      <NoteEditor
        triggerRef={triggerRef}
        isOpen={isEditing}
        onOpenChange={setIsEditing}
        id={category.id}
        title={t('{{name}}: description', { name: category.name })}
        placeholder={t('What is this category for?')}
      />
    </>
  );
}

/**
 * Scheduled transactions still to come this month, inside the balance card
 * like YNAB's: how many there are (a click lists them) and what's left
 * once they've gone out.
 */
export function UpcomingBox({
  category,
  items,
  total,
  balance,
  onCover,
  coverAmount,
}: {
  category: CategoryEntity;
  items: Upcoming[];
  total: number;
  balance: number;
  /** No target: assigns what the bills still need. */
  onCover?: () => void;
  coverAmount: number;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const { data: payees } = usePayeesById();
  const { data: accounts } = useAccounts();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const after = balance + total;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        marginTop: 4,
        padding: '10px 12px',
        borderRadius: 10,
        background: gw.goldSoft,
        color: gw.white,
        fontSize: 14,
        fontWeight: 600,
      }}
    >
      <div
        style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}
      >
        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(true)}
          className={css({
            padding: 0,
            border: 0,
            background: 'transparent',
            color: gw.white,
            font: 'inherit',
            textDecoration: 'underline',
            textUnderlineOffset: 3,
            cursor: 'pointer',
            '&:hover': { color: gw.gold },
          })}
        >
          {items.length === 1
            ? t('1 upcoming transaction')
            : t('{{number}} upcoming transactions', { number: items.length })}
        </button>
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
          <PrivacyFilter>{format(total, 'financial')}</PrivacyFilter>
        </span>
      </div>
      <div
        style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}
      >
        <span>
          <Trans>Left after these</Trans>
        </span>
        <span
          style={{
            fontVariantNumeric: 'tabular-nums',
            color: after < 0 ? gw.red : gw.white,
          }}
        >
          <PrivacyFilter>{format(after, 'financial')}</PrivacyFilter>
        </span>
      </div>
      {onCover && (
        <PaneButton isPrimary onPress={onCover}>
          <PrivacyFilter>
            {t('Assign {{amount}} for these', {
              amount: format(coverAmount, 'financial'),
            })}
          </PrivacyFilter>
        </PaneButton>
      )}
      <GwPopover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="left"
        width={560}
        style={{ maxWidth: 'calc(100vw - 32px)', padding: 0 }}
      >
        <TransactionsSheet
          title={t('Upcoming')}
          categoryName={category.name}
          rows={items.map(item => ({
            // Upcoming rows show in All Accounts as previews of the schedule.
            id: `preview/${item.id}`,
            date: item.date,
            amount: item.amount,
            account:
              (item.account &&
                accounts?.find(account => account.id === item.account)?.name) ||
              null,
            payee: item.payInN
              ? payInNLabel(item.payInN)
              : (item.payee && payees?.[item.payee]?.name) ||
                item.scheduleName ||
                t('Scheduled'),
            memo: null,
          }))}
          emptyText={t('Nothing upcoming.')}
          footer={
            <FooterButton isPrimary onPress={() => setIsOpen(false)}>
              <Trans>Close</Trans>
            </FooterButton>
          }
        />
      </GwPopover>
    </div>
  );
}

/** "Klarna · Headphones 2/4", for a Pay in N instalment. */
function payInNLabel({
  provider,
  shop,
  n,
  count,
}: NonNullable<Upcoming['payInN']>) {
  return `${provider} · ${shop}${n != null ? ` ${n}/${count}` : ''}`;
}

/**
 * A category's note for one month. YNAB keeps one note per category; here
 * that note is the category's description, and each month gets its own.
 */
export function monthNoteId(categoryId: string, month: string) {
  return `gw-month-note:${categoryId}:${month}`;
}

export function NotesCard({
  id,
  modalName,
  title,
  emptyText,
}: {
  id: string;
  /** The editor's heading. */
  modalName: string;
  title: string;
  emptyText: string;
}) {
  const notes = useNotes(id);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isEditing, setIsEditing] = useState(false);

  return (
    <Card
      title={title}
      action={
        <button
          type="button"
          ref={triggerRef}
          onClick={() => setIsEditing(true)}
          className={css({
            border: 0,
            padding: '4px 8px',
            borderRadius: 8,
            background: 'transparent',
            color: gw.lilac,
            font: 'inherit',
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
            '&:hover': { background: gw.tile },
          })}
        >
          {notes ? <Trans>Edit</Trans> : <Trans>Add</Trans>}
        </button>
      }
    >
      <p
        style={{
          margin: 0,
          fontSize: 14,
          color: notes ? gw.text : gw.muted,
          whiteSpace: 'pre-wrap',
        }}
      >
        {notes || emptyText}
      </p>
      <NoteEditor
        triggerRef={triggerRef}
        isOpen={isEditing}
        onOpenChange={setIsEditing}
        id={id}
        title={modalName}
      />
    </Card>
  );
}

function PaneButton({
  children,
  isPrimary,
  guide,
  onPress,
}: {
  children: ReactNode;
  isPrimary?: boolean;
  /** The name "Show me" points at it by. */
  guide?: string;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      data-guide={guide}
      onClick={onPress}
      className={css({
        width: '100%',
        minHeight: 40,
        padding: '0 16px',
        borderRadius: 10,
        border: 0,
        background: isPrimary ? gw.gold : gw.tile,
        color: isPrimary ? gw.onGold : gw.text,
        font: 'inherit',
        fontSize: 15,
        fontWeight: 700,
        cursor: 'pointer',
        '&:hover': { background: isPrimary ? gw.goldHover : gw.tileHover },
      })}
    >
      {children}
    </button>
  );
}

function Banner({
  tone,
  children,
}: {
  tone: 'good' | 'need' | 'quiet';
  children: ReactNode;
}) {
  const colours = {
    good: [gw.readyBg, gw.white],
    need: [gw.goldSoft, gw.white],
    quiet: [gw.tile, gw.lilac],
  }[tone];
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 10,
        padding: 14,
        borderRadius: 12,
        background: colours[0],
        color: colours[1],
        fontWeight: 600,
        fontSize: 14,
        textAlign: 'center',
      }}
    >
      {children}
    </div>
  );
}

/** The amount in the target banner, picked out so it reads at a glance. */
const amountChipClass = css({
  display: 'inline-block',
  padding: '1px 8px',
  borderRadius: 6,
  background: gw.gold,
  color: gw.onGold,
  fontVariantNumeric: 'tabular-nums',
});

/** A ring that fills as the target gets funded, with a tick once it's met. */
function ProgressRing({ progress }: { progress: number }) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const isDone = progress >= 100;
  return (
    <div style={{ position: 'relative', width: 84, height: 84 }}>
      <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke={gw.tile}
          strokeWidth="8"
        />
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke={isDone ? gw.green : gw.gold}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${(progress / 100) * circumference} ${circumference}`}
          transform="rotate(-90 42 42)"
        />
      </svg>
      <span
        style={{
          position: 'absolute',
          inset: 0,
          display: 'grid',
          placeItems: 'center',
          fontSize: 18,
          fontWeight: 700,
          color: isDone ? gw.green : gw.text,
        }}
      >
        {isDone ? (
          <span style={{ transform: 'scale(1.8)', display: 'flex' }}>
            <CheckIcon />
          </span>
        ) : (
          `${progress}%`
        )}
      </span>
    </div>
  );
}
