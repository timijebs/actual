import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import { amountToInteger } from '@actual-app/core/shared/util';
import type { CategoryEntity } from '@actual-app/core/types/models';
import type { Template } from '@actual-app/core/types/models/templates';
import { css } from '@emotion/css';

import { useBudgetActions } from '#budget';
import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { TemplateSentence } from '#components/budget/goals/TemplateSentence';
import { getGoalProgress } from '#components/budget/util';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useNotes } from '#hooks/useNotes';
import { usePayeesById } from '#hooks/usePayees';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';
import { envelopeBudget } from '#spreadsheet/bindings';

import { AutoAssignList, useAutoAssignPreview } from './AutoAssign';
import { NoteEditor } from './NoteEditor';
import { CheckIcon } from './PlanTable';
import { splitEmoji } from './planUtils';
import { BoltIcon, Card, Divider, Line } from './SideCards';
import { TargetEditor } from './TargetEditor';
import { gw, scrollAreaStyle } from './tokens';
import { useSnoozed } from './useSnoozed';
import { useUpcoming } from './useUpcoming';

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

  return (
    <aside
      aria-label={t('{{name}} details', { name: label })}
      style={{
        // On smaller screens the pane gives up width before the table does.
        flex: '0 4 340px',
        minWidth: 260,
        // The pane scrolls on its own, like YNAB's.
        overflowY: 'auto',
        paddingBottom: 24,
        ...scrollAreaStyle,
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
      <BalanceCard categoryId={category.id} />
      <UpcomingCard categoryId={category.id} month={month} />
      <TargetCard category={category} month={month} label={label} />
      <Card title={t('Auto-Assign')} icon={<BoltIcon />}>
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

function BalanceCard({ categoryId }: { categoryId: string }) {
  const { t } = useTranslation();
  const format = useFormat();
  const { budgeted, spent, balance } = useCategoryCells(categoryId);
  const [isOpen, setIsOpen] = useState(true);
  const carried = balance - budgeted - spent;
  const pillColours =
    balance < 0
      ? [gw.red, gw.onRed]
      : balance > 0
        ? [gw.green, gw.onGreen]
        : [gw.zero, gw.onZero];

  return (
    <Card
      title={t('Available balance')}
      action={
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              padding: '3px 10px',
              borderRadius: 999,
              background: pillColours[0],
              color: pillColours[1],
              fontSize: 14,
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <PrivacyFilter>{format(balance, 'financial')}</PrivacyFilter>
          </span>
          <CollapseButton
            isOpen={isOpen}
            label={t('Available balance')}
            onToggle={() => setIsOpen(!isOpen)}
          />
        </span>
      }
    >
      {isOpen && (
        <>
          <Line
            label={t('Left over from last month')}
            value={format(carried, 'financial')}
          />
          <Line
            label={t('Assigned this month')}
            value={format(budgeted, 'financial')}
          />
          <Line label={t('Spending')} value={format(spent, 'financial')} />
        </>
      )}
    </Card>
  );
}

function parseTemplates(goalDef: string | null | undefined): Template[] {
  if (!goalDef) return [];
  try {
    const parsed: unknown = JSON.parse(goalDef);
    return Array.isArray(parsed)
      ? (parsed as Template[]).filter(template => template.type !== 'error')
      : [];
  } catch {
    return [];
  }
}

/**
 * The goal Actual's target engine works out for this month. The sheet only
 * holds it for months where targets were run, so ask the engine directly.
 */
function useProjectedGoal(
  categoryId: string,
  month: string,
  templates: Template[],
) {
  const [goal, setGoal] = useState<number | null>(null);
  const key = JSON.stringify(templates);
  useEffect(() => {
    let isCurrent = true;
    const parsed: Template[] = JSON.parse(key);
    if (parsed.length === 0) {
      setGoal(null);
      return;
    }
    void send('budget/dry-run-category-template', {
      month,
      categoryId,
      templates: parsed,
    }).then(result => {
      if (isCurrent) setGoal(result.goal);
    });
    return () => {
      isCurrent = false;
    };
  }, [categoryId, month, key]);
  return goal;
}

function TargetCard({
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
  const dispatch = useDispatch();
  const applyBudgetAction = useBudgetActions();
  const { data: categories } = useCategories();
  const snooze = useSnoozed(month);
  const cells = useCategoryCells(category.id);
  const templates = parseTemplates(category.goal_def);
  const projected = useProjectedGoal(category.id, month, templates);
  const [isOpen, setIsOpen] = useState(true);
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

  // A long-term goal with nothing left to do this month reports no goal,
  // so fall back to 0 while the engine's answer is on its way.
  const goal = cells.goal ?? projected ?? 0;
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
    <Card
      title={t('Target')}
      action={
        <CollapseButton
          isOpen={isOpen}
          label={t('Target')}
          onToggle={() => setIsOpen(!isOpen)}
        />
      }
    >
      {isOpen && isEditing && (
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
      {isOpen && !isEditing && !hasTarget && (
        <>
          <p style={{ margin: 0, fontWeight: 600, fontSize: 15 }}>
            {t('How much do you need for {{name}}?', { name: label })}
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
      {isOpen && !isEditing && hasTarget && (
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
              <Trans>Snoozed for this month</Trans>
            </Banner>
          ) : isMet ? (
            <Banner tone="good">
              <Trans>You've met your target!</Trans>
            </Banner>
          ) : (
            <Banner tone="need">
              <PrivacyFilter>
                {t('Assign {{amount}} more this month to stay on track', {
                  amount: format(need, 'financial'),
                })}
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
            <Trans>Snooze target for this month</Trans>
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
 * YNAB's upcoming transactions: scheduled bills that will land in this
 * category later in the month.
 */
function UpcomingCard({
  categoryId,
  month,
}: {
  categoryId: string;
  month: string;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const { data: payees } = usePayeesById();
  const items = useUpcoming(month).get(categoryId) ?? [];
  if (items.length === 0) return null;
  const total = items.reduce((sum, item) => sum + item.amount, 0);

  return (
    <Card title={t('Upcoming transactions')}>
      {items.map(item => (
        <Line
          key={item.id}
          label={`${monthUtils.format(item.date, 'MMM d')} · ${
            (item.payee && payees?.[item.payee]?.name) ||
            item.scheduleName ||
            t('Scheduled')
          }`}
          value={format(item.amount, 'financial')}
        />
      ))}
      {items.length > 1 && (
        <>
          <Divider />
          <Line label={t('Total')} value={format(total, 'financial')} isBold />
        </>
      )}
    </Card>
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

function CollapseButton({
  isOpen,
  label,
  onToggle,
}: {
  isOpen: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={isOpen}
      aria-label={label}
      onClick={onToggle}
      className={css({
        display: 'grid',
        placeItems: 'center',
        width: 28,
        height: 28,
        padding: 0,
        border: 0,
        borderRadius: 8,
        background: 'transparent',
        color: gw.muted,
        cursor: 'pointer',
        '&:hover': { background: gw.tile, color: gw.text },
      })}
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        style={{
          transform: isOpen ? undefined : 'rotate(-90deg)',
          transition: 'transform 120ms',
        }}
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
    </button>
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
    need: [gw.goldSoft, gw.gold],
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
