import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import { amountToInteger } from '@actual-app/core/shared/util';
import type { CategoryEntity } from '@actual-app/core/types/models';
import type { TransObjectLiteral } from '@actual-app/core/types/util';
import { css } from '@emotion/css';

import { useBudgetActions } from '#budget';
import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { TemplateSentence } from '#components/budget/goals/TemplateSentence';
import { getGoalProgress } from '#components/budget/util';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useAccounts } from '#hooks/useAccounts';
import { useCategories } from '#hooks/useCategories';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';
import { useNotes } from '#hooks/useNotes';
import { usePayeesById } from '#hooks/usePayees';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';
import { envelopeBudget } from '#spreadsheet/bindings';

import { AutoAssignList, useAutoAssignPreview } from './AutoAssign';
import { GwPopover } from './GwPopover';
import { NoteEditor } from './NoteEditor';
import { availablePill, CheckIcon, sumAmounts } from './PlanTable';
import { describeCategory, splitEmoji } from './planUtils';
import type { CategoryNumbers } from './planUtils';
import { BoltIcon, Card, Divider, Line } from './SideCards';
import { EditorButton, TargetEditor } from './TargetEditor';
import { gw, scrollAreaClass } from './tokens';
import { parseTemplates, useMonthGoals } from './useMonthGoals';
import type { MonthGoal } from './useMonthGoals';
import { useSnoozed } from './useSnoozed';
import { useUpcoming } from './useUpcoming';
import type { Upcoming } from './useUpcoming';

type CategoryPaneProps = {
  category: CategoryEntity;
  month: string;
};

/**
 * The right-hand pane for one selected category, laid out like YNAB:
 * its available balance, its target, Auto-Assign just for it, and notes.
 */
export function CategoryPane({ category, month }: CategoryPaneProps) {
  const { t } = useTranslation();
  const preview = useAutoAssignPreview(month, [category.id]);
  const { emoji, label } = splitEmoji(category.name);
  const projected = useMonthGoals(month).get(category.id);

  return (
    <aside
      className={scrollAreaClass}
      aria-label={t('{{name}} details', { name: label })}
      style={{
        // On smaller screens the pane gives up width before the table does.
        flex: '0 4 340px',
        minWidth: 260,
        // The pane scrolls on its own, like YNAB's.
        overflowY: 'scroll',
        paddingBottom: 24,
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
      }}
    >
      <header style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <h2
          style={{
            margin: '4px 0 0',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 22,
            fontWeight: 600,
            color: gw.text,
          }}
        >
          {emoji && <span aria-hidden="true">{emoji}</span>}
          {label}
        </h2>
        <Description category={category} />
      </header>
      <BalanceCard category={category} month={month} projected={projected} />
      <TargetCard
        category={category}
        month={month}
        label={label}
        projected={projected}
      />
      <Card title={t('Quick fill')} icon={<BoltIcon />} tone="quick">
        <AutoAssignList
          month={month}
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

function useCategoryCells(categoryId: string) {
  const budgeted =
    useEnvelopeSheetValue(envelopeBudget.catBudgeted(categoryId)) ?? 0;
  const spent =
    useEnvelopeSheetValue(envelopeBudget.catSumAmount(categoryId)) ?? 0;
  const balance =
    useEnvelopeSheetValue(envelopeBudget.catBalance(categoryId)) ?? 0;
  const goal = useEnvelopeSheetValue(envelopeBudget.catGoal(categoryId));
  const longGoal = useEnvelopeSheetValue(
    envelopeBudget.catLongGoal(categoryId),
  );
  return {
    budgeted,
    spent,
    balance,
    goal: typeof goal === 'number' ? goal : null,
    isLongGoal: longGoal === 1,
  };
}

/** A category's numbers this month, with its target worked out as the Plan does. */
function useNumbers(
  categoryId: string,
  month: string,
  projected: MonthGoal | undefined,
): CategoryNumbers {
  const cells = useCategoryCells(categoryId);
  const snooze = useSnoozed(month);
  return {
    ...cells,
    goal: projected ? projected.goal : cells.goal,
    isLongGoal: projected ? projected.isLongGoal : cells.isLongGoal,
    isSnoozed: snooze.ids.includes(categoryId),
  };
}

function BalanceCard({
  category,
  month,
  projected,
}: {
  category: CategoryEntity;
  month: string;
  projected: MonthGoal | undefined;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const numbers = useNumbers(category.id, month, projected);
  const { budgeted, spent, balance } = numbers;
  const upcoming = useUpcoming(month).get(category.id) ?? [];
  const upcomingTotal = sumAmounts(upcoming);
  const { status, progress, snoozed } = describeCategory(
    numbers,
    format.currency.decimalPlaces,
  );
  // The same pill as the category's row in the Plan.
  const pill = availablePill({
    status,
    balance,
    goal: numbers.goal,
    progress,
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
            height: 24,
            padding: '0 10px',
            borderRadius: 999,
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
      <Line label={t('Spending')} value={format(spent, 'financial')} />
      {upcoming.length > 0 && (
        <UpcomingBox
          category={category}
          items={upcoming}
          total={upcomingTotal}
          balance={balance}
        />
      )}
    </Card>
  );
}

function TargetCard({
  category,
  month,
  label,
  projected,
}: {
  category: CategoryEntity;
  month: string;
  label: string;
  projected: MonthGoal | undefined;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const dispatch = useDispatch();
  const applyBudgetAction = useBudgetActions();
  const { data: categories } = useCategories();
  const snooze = useSnoozed(month);
  const cells = useNumbers(category.id, month, projected);
  const templates = parseTemplates(category.goal_def);
  const [isEditing, setIsEditing] = useState(false);

  const openAdvanced = () =>
    dispatch(
      pushModal({
        modal: {
          name: 'category-automations-edit',
          options: { categoryId: category.id, month },
        },
      }),
    );

  // A long-term goal with nothing left to do this month reports no goal.
  const goal = cells.goal ?? 0;
  const hasTarget = templates.length > 0;
  const isSnoozed = snooze.ids.includes(category.id);
  const have = cells.isLongGoal ? cells.balance : cells.budgeted;
  const decimals = format.currency.decimalPlaces;
  const progress = hasTarget ? getGoalProgress(have, goal, decimals) : 0;
  const need = hasTarget ? Math.max(0, goal - have) : 0;
  const isMet = hasTarget && (need === 0 || isSnoozed);

  const categoryNames: Record<string, string> = {};
  for (const other of categories?.list ?? []) {
    categoryNames[other.id] = other.name;
  }

  return (
    <Card title={t('Target')}>
      {isEditing && (
        <TargetEditor
          categoryId={category.id}
          month={month}
          templates={templates}
          onDone={() => setIsEditing(false)}
          onOpenAdvanced={() => {
            setIsEditing(false);
            openAdvanced();
          }}
        />
      )}
      {!isEditing && !hasTarget && (
        <>
          <p style={{ margin: 0, fontWeight: 600, fontSize: 15 }}>
            {t('What should {{name}} hold?', { name: label })}
          </p>
          <p style={{ margin: 0, color: gw.muted, fontSize: 14 }}>
            <Trans>
              When you create a target, GuapWise tells you how much to set aside
              each month to stay on track.
            </Trans>
          </p>
          <PaneButton onPress={() => setIsEditing(true)} isPrimary>
            <Trans>Create target</Trans>
          </PaneButton>
        </>
      )}
      {!isEditing && hasTarget && (
        <>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              fontWeight: 600,
              fontSize: 14,
            }}
          >
            {templates.map((template, index) => (
              <span key={index}>
                {template.type === 'simple' ? (
                  // Actual's sentence doesn't cover its plain monthly
                  // template, which YNAB's monthly targets import as.
                  t('Set aside {{amount}} each month', {
                    amount: format(
                      amountToInteger(template.monthly ?? 0),
                      'financial',
                    ),
                  })
                ) : (
                  <TemplateSentence
                    template={template}
                    categoryNameMap={categoryNames}
                  />
                )}
              </span>
            ))}
          </div>
          <Divider />
          <div style={{ display: 'grid', placeItems: 'center', padding: 8 }}>
            <ProgressRing progress={isMet ? 100 : progress} />
          </div>
          {isSnoozed ? (
            <Banner tone="quiet">
              <Trans>Paused for this month</Trans>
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
              <PaneButton
                isPrimary
                onPress={() =>
                  applyBudgetAction.mutate({
                    month,
                    type: 'budget-amount',
                    args: {
                      category: category.id,
                      amount: cells.budgeted + need,
                    },
                  })
                }
              >
                <Trans>Assign</Trans>
              </PaneButton>
            </Banner>
          )}
          <Line
            label={
              cells.isLongGoal ? t('Balance needed') : t('Needed this month')
            }
            value={format(goal, 'financial')}
          />
          <Line
            label={cells.isLongGoal ? t('Current balance') : t('Funded')}
            value={format(have, 'financial')}
          />
          <Divider />
          <Line label={t('To go')} value={format(need, 'financial')} isBold />
          <PaneButton onPress={() => setIsEditing(true)}>
            <Trans>Edit target</Trans>
          </PaneButton>
          <label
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
function Description({ category }: { category: CategoryEntity }) {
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
          padding: 0,
          border: 0,
          background: 'transparent',
          color: gw.muted,
          font: 'inherit',
          fontSize: 13,
          fontStyle: description ? 'normal' : 'italic',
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
function UpcomingBox({
  category,
  items,
  total,
  balance,
}: {
  category: CategoryEntity;
  items: Upcoming[];
  total: number;
  balance: number;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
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
          {t('{{count}} upcoming transaction', { count: items.length })}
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
      <GwPopover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="left"
        width={420}
        style={{ padding: 0 }}
      >
        <div style={{ padding: '14px 16px 8px' }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
            <Trans>Upcoming</Trans>
          </h3>
          <span style={{ fontSize: 13, color: gw.muted }}>{category.name}</span>
        </div>
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: 13,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <thead>
            <tr style={{ color: gw.muted, textAlign: 'left' }}>
              {[t('Account'), t('Date'), t('Payee')].map(heading => (
                <th
                  key={heading}
                  style={{
                    padding: '6px 16px',
                    fontWeight: 600,
                    fontSize: 11,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    borderBottom: `1px solid ${gw.line}`,
                  }}
                >
                  {heading}
                </th>
              ))}
              <th
                style={{
                  padding: '6px 16px',
                  fontWeight: 600,
                  fontSize: 11,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  textAlign: 'right',
                  borderBottom: `1px solid ${gw.line}`,
                }}
              >
                <Trans>Amount</Trans>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map(item => (
              <tr key={item.id}>
                <td style={{ padding: '8px 16px' }}>
                  {(item.account &&
                    accounts?.find(account => account.id === item.account)
                      ?.name) ||
                    '–'}
                </td>
                <td style={{ padding: '8px 16px', whiteSpace: 'nowrap' }}>
                  {monthUtils.format(item.date, dateFormat)}
                </td>
                <td style={{ padding: '8px 16px' }}>
                  {(item.payee && payees?.[item.payee]?.name) ||
                    item.scheduleName ||
                    t('Scheduled')}
                </td>
                <td
                  style={{
                    padding: '8px 16px',
                    textAlign: 'right',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <PrivacyFilter>
                    {format(item.amount, 'financial')}
                  </PrivacyFilter>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            padding: '10px 16px 14px',
          }}
        >
          <EditorButton isPrimary onPress={() => setIsOpen(false)}>
            <Trans>Close</Trans>
          </EditorButton>
        </div>
      </GwPopover>
    </div>
  );
}

/**
 * A category's note for one month. YNAB keeps one note per category; here
 * that note is the category's description, and each month gets its own.
 */
export function monthNoteId(categoryId: string, month: string) {
  return `gw-month-note:${categoryId}:${month}`;
}

function NotesCard({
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
  onPress,
}: {
  children: ReactNode;
  isPrimary?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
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
