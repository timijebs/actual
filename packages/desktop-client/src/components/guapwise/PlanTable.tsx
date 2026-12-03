import { useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import type {
  CategoryEntity,
  CategoryGroupEntity,
} from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { SheetNameProvider } from '#hooks/useSheetName';
import { envelopeBudget } from '#spreadsheet/bindings';

import { describeCategory, matchesFilter, splitEmoji } from './planUtils';
import type { CategoryNumbers, CategoryStatus, PlanFilter } from './planUtils';
import { gw } from './tokens';

type PlanTableProps = {
  months: string[];
  groups: CategoryGroupEntity[];
  collapsed: string[];
  filter: PlanFilter;
  onToggleGroup: (id: string) => void;
  onSetBudget: (month: string, categoryId: string, amount: number) => void;
  onShowActivity: (categoryId: string, month: string) => void;
  onAddGroup: () => void;
  onUndo: () => void;
  onRedo: () => void;
};

export function gridColumns(monthCount: number) {
  const name = monthCount === 1 ? 'minmax(240px, 3fr)' : 'minmax(200px, 1.6fr)';
  return `${name} repeat(${monthCount}, minmax(${monthCount === 1 ? 252 : 228}px, 1fr))`;
}

/**
 * One month's three columns. With several months shown, each month gets a
 * divider and its own tint so the months read as separate cards.
 */
function MonthBlock({
  index,
  monthCount,
  children,
}: {
  index: number;
  monthCount: number;
  children: ReactNode;
}) {
  const isMulti = monthCount > 1;
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
        columnGap: 12,
        alignItems: 'center',
        alignSelf: 'stretch',
        ...(isMulti && {
          // Stretch to the row's full height, and to its right edge on the
          // last month, so each month's shading runs end to end.
          margin: index === monthCount - 1 ? '-10px -20px -10px 0' : '-10px 0',
          padding:
            index === monthCount - 1 ? '10px 32px 10px 12px' : '10px 12px',
          borderLeft: `2px solid ${gw.tile}`,
          background: index % 2 === 1 ? gw.monthTint : undefined,
        }),
      }}
    >
      {children}
    </div>
  );
}

const rowBase: CSSProperties = {
  display: 'grid',
  alignItems: 'center',
  columnGap: 16,
  padding: '10px 20px',
  fontSize: 15,
};

const numberStyle: CSSProperties = {
  textAlign: 'right',
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
};

export function PlanTable({
  months,
  groups,
  collapsed,
  filter,
  onToggleGroup,
  onSetBudget,
  onShowActivity,
  onAddGroup,
  onUndo,
  onRedo,
}: PlanTableProps) {
  const { t } = useTranslation();
  const columns = gridColumns(months.length);

  return (
    <div
      style={{
        flex: '1 1 640px',
        minWidth: 0,
        borderRadius: 18,
        overflowX: 'auto',
        background: gw.surface,
        border: `1px solid ${gw.line}`,
        alignSelf: 'flex-start',
      }}
    >
      <div
        role="toolbar"
        aria-label={t('Plan actions')}
        style={{
          display: 'flex',
          gap: 6,
          alignItems: 'center',
          flexWrap: 'wrap',
          padding: '8px 12px',
          background: gw.surfaceRaised,
          borderBottom: `1px solid ${gw.line}`,
        }}
      >
        <ToolbarButton primary onPress={onAddGroup}>
          <PlusIcon />
          <Trans>Category group</Trans>
        </ToolbarButton>
        <ToolbarButton onPress={onUndo}>
          <UndoIcon />
          <Trans>Undo</Trans>
        </ToolbarButton>
        <ToolbarButton onPress={onRedo}>
          <span style={{ display: 'flex', transform: 'scaleX(-1)' }}>
            <UndoIcon />
          </span>
          <Trans>Redo</Trans>
        </ToolbarButton>
      </div>

      {months.length > 1 && (
        <div
          style={{
            ...rowBase,
            gridTemplateColumns: columns,
            paddingBottom: 0,
            color: gw.text,
            fontWeight: 800,
            fontSize: 14,
          }}
        >
          <div />
          {months.map(month => (
            <div
              key={month}
              style={{
                alignSelf: 'stretch',
                margin:
                  months.indexOf(month) === months.length - 1
                    ? '-10px -20px 0 0'
                    : '-10px 0 0',
                padding:
                  months.indexOf(month) === months.length - 1
                    ? '10px 32px 4px 12px'
                    : '10px 12px 4px',
                borderLeft: `2px solid ${gw.tile}`,
                background:
                  months.indexOf(month) % 2 === 1 ? gw.monthTint : undefined,
              }}
            >
              <div
                style={{
                  textAlign: 'center',
                  padding: '4px 0',
                  borderRadius: 8,
                  background:
                    month === monthUtils.currentMonth()
                      ? gw.goldSoft
                      : gw.surfaceRaised,
                  color:
                    month === monthUtils.currentMonth() ? gw.gold : gw.text,
                }}
              >
                {monthUtils.format(month, 'MMMM yyyy')}
              </div>
            </div>
          ))}
        </div>
      )}

      <div
        role="row"
        style={{
          ...rowBase,
          gridTemplateColumns: columns,
          fontSize: 12,
          fontWeight: 800,
          letterSpacing: '0.07em',
          textTransform: 'uppercase',
          color: gw.muted,
          borderBottom: `1px solid ${gw.line}`,
        }}
      >
        <div role="columnheader">
          <Trans>Category</Trans>
        </div>
        {months.map(month => (
          <MonthBlock
            key={month}
            index={months.indexOf(month)}
            monthCount={months.length}
          >
            <MonthHeaders />
          </MonthBlock>
        ))}
      </div>

      {groups.map(group => {
        const isCollapsed = collapsed.includes(group.id);
        const categories = (group.categories ?? []).filter(
          category => !category.hidden,
        );
        return (
          <div key={group.id} role="rowgroup">
            <GroupRow
              group={group}
              months={months}
              columns={columns}
              isCollapsed={isCollapsed}
              hasCategories={categories.length > 0}
              onToggle={() => onToggleGroup(group.id)}
            />
            {!isCollapsed &&
              categories.map(category => (
                <SheetNameProvider
                  key={category.id}
                  name={monthUtils.sheetForMonth(months[0])}
                >
                  <CategoryRow
                    category={category}
                    months={months}
                    columns={columns}
                    filter={filter}
                    onSetBudget={onSetBudget}
                    onShowActivity={onShowActivity}
                  />
                </SheetNameProvider>
              ))}
          </div>
        );
      })}
    </div>
  );
}

function MonthHeaders() {
  return (
    <>
      <div role="columnheader" style={{ textAlign: 'right' }}>
        <Trans>Assigned</Trans>
      </div>
      <div role="columnheader" style={{ textAlign: 'right' }}>
        <Trans>Activity</Trans>
      </div>
      <div role="columnheader" style={{ textAlign: 'right' }}>
        <Trans>Available</Trans>
      </div>
    </>
  );
}

type GroupRowProps = {
  group: CategoryGroupEntity;
  months: string[];
  columns: string;
  isCollapsed: boolean;
  hasCategories: boolean;
  onToggle: () => void;
};

function GroupRow({
  group,
  months,
  columns,
  isCollapsed,
  hasCategories,
  onToggle,
}: GroupRowProps) {
  const { t } = useTranslation();
  return (
    <div
      role="row"
      style={{
        ...rowBase,
        gridTemplateColumns: columns,
        background: gw.surfaceRaised,
        fontWeight: 800,
        borderBottom: `1px solid ${gw.line}`,
      }}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!isCollapsed}
        aria-label={
          isCollapsed
            ? t('Expand {{name}}', { name: group.name })
            : t('Collapse {{name}}', { name: group.name })
        }
        className={css({
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          minHeight: 32,
          padding: 0,
          border: 0,
          background: 'transparent',
          color: gw.text,
          font: 'inherit',
          fontSize: 16,
          cursor: 'pointer',
          textAlign: 'left',
        })}
      >
        <span
          style={{
            display: 'flex',
            transform:
              isCollapsed || !hasCategories ? 'rotate(-90deg)' : undefined,
            color: gw.muted,
          }}
        >
          <ChevronDownIcon />
        </span>
        {group.name}
      </button>
      {months.map(month => (
        <SheetNameProvider key={month} name={monthUtils.sheetForMonth(month)}>
          <MonthBlock index={months.indexOf(month)} monthCount={months.length}>
            <GroupMonthCells groupId={group.id} />
          </MonthBlock>
        </SheetNameProvider>
      ))}
    </div>
  );
}

function GroupMonthCells({ groupId }: { groupId: string }) {
  const format = useFormat();
  const budgeted = useEnvelopeSheetValue(envelopeBudget.groupBudgeted(groupId));
  const spent = useEnvelopeSheetValue(envelopeBudget.groupSumAmount(groupId));
  const balance = useEnvelopeSheetValue(envelopeBudget.groupBalance(groupId));
  return (
    <>
      <Amount style={numberStyle}>{format(budgeted ?? 0, 'financial')}</Amount>
      <Amount style={{ ...numberStyle, color: gw.muted }}>
        {format(spent ?? 0, 'financial')}
      </Amount>
      <Amount style={numberStyle}>{format(balance ?? 0, 'financial')}</Amount>
    </>
  );
}

type CategoryRowProps = {
  category: CategoryEntity;
  months: string[];
  columns: string;
  filter: PlanFilter;
  onSetBudget: (month: string, categoryId: string, amount: number) => void;
  onShowActivity: (categoryId: string, month: string) => void;
};

function useCategoryNumbers(categoryId: string): CategoryNumbers {
  const budgeted = useEnvelopeSheetValue(
    envelopeBudget.catBudgeted(categoryId),
  );
  const spent = useEnvelopeSheetValue(envelopeBudget.catSumAmount(categoryId));
  const balance = useEnvelopeSheetValue(envelopeBudget.catBalance(categoryId));
  const goal = useEnvelopeSheetValue(envelopeBudget.catGoal(categoryId));
  const longGoal = useEnvelopeSheetValue(
    envelopeBudget.catLongGoal(categoryId),
  );
  return {
    budgeted: budgeted ?? 0,
    spent: spent ?? 0,
    balance: balance ?? 0,
    goal: typeof goal === 'number' ? goal : null,
    isLongGoal: longGoal === 1,
  };
}

const barColour: Record<CategoryStatus, string> = {
  funded: gw.green,
  underfunded: gw.gold,
  overspent: gw.red,
  empty: gw.zero,
};

function CategoryRow({
  category,
  months,
  columns,
  filter,
  onSetBudget,
  onShowActivity,
}: CategoryRowProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const numbers = useCategoryNumbers(category.id);
  const { status, progress, need, outflow } = describeCategory(
    numbers,
    format.currency.decimalPlaces,
  );

  if (!matchesFilter(filter, status, numbers)) {
    return null;
  }

  const { emoji, label } = splitEmoji(category.name);

  let hint: string | null = null;
  let hintColour: string = gw.muted;
  if (status === 'underfunded') {
    hint = t('{{amount}} more needed this month', {
      amount: format(need, 'financial'),
    });
    hintColour = gw.gold;
  } else if (status === 'overspent') {
    hint = t('Overspent {{amount}}', {
      amount: format(-numbers.balance, 'financial'),
    });
    hintColour = gw.red;
  } else if (status === 'funded' && outflow > 0) {
    hint = t('Spent {{spent}} of {{assigned}}', {
      spent: format(outflow, 'financial'),
      assigned: format(numbers.budgeted, 'financial'),
    });
  } else if (status === 'funded' && numbers.goal != null) {
    hint = t('Funded');
  }

  return (
    <div
      role="row"
      className={css({
        ...rowBase,
        gridTemplateColumns: columns,
        borderBottom: `1px solid ${gw.line}`,
        '&:hover': { background: gw.rowHover },
      })}
    >
      <div
        role="rowheader"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 7,
          paddingLeft: 24,
          minWidth: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              fontWeight: 600,
              minWidth: 0,
            }}
          >
            {emoji && (
              <span aria-hidden="true" style={{ fontSize: 18, lineHeight: 1 }}>
                {emoji}
              </span>
            )}
            <span
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {label}
            </span>
          </span>
          {hint && months.length === 1 && (
            <PrivacyFilter>
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  color: hintColour,
                  whiteSpace: 'nowrap',
                }}
              >
                {hint}
              </span>
            </PrivacyFilter>
          )}
        </div>
        <div
          role="progressbar"
          aria-label={t('{{name}} progress', { name: label })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          style={{
            height: 6,
            borderRadius: 999,
            background: gw.line,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${progress}%`,
              height: '100%',
              borderRadius: 999,
              background: barColour[status],
            }}
          />
        </div>
      </div>
      {months.map(month => (
        <SheetNameProvider key={month} name={monthUtils.sheetForMonth(month)}>
          <MonthBlock index={months.indexOf(month)} monthCount={months.length}>
            <CategoryMonthCells
              category={category}
              month={month}
              onSetBudget={onSetBudget}
              onShowActivity={onShowActivity}
            />
          </MonthBlock>
        </SheetNameProvider>
      ))}
    </div>
  );
}

const pillColours: Record<CategoryStatus, [string, string]> = {
  funded: [gw.green, gw.onGreen],
  underfunded: [gw.gold, gw.onGold],
  overspent: [gw.red, gw.onRed],
  empty: [gw.zero, gw.onZero],
};

type CategoryMonthCellsProps = {
  category: CategoryEntity;
  month: string;
  onSetBudget: (month: string, categoryId: string, amount: number) => void;
  onShowActivity: (categoryId: string, month: string) => void;
};

function CategoryMonthCells({
  category,
  month,
  onSetBudget,
  onShowActivity,
}: CategoryMonthCellsProps) {
  const format = useFormat();
  const numbers = useCategoryNumbers(category.id);
  const { status } = describeCategory(numbers, format.currency.decimalPlaces);
  const [background, foreground] = pillColours[status];

  return (
    <>
      <AssignedInput
        value={numbers.budgeted}
        label={category.name}
        onSave={amount => onSetBudget(month, category.id, amount)}
      />
      <button
        type="button"
        onClick={() => onShowActivity(category.id, month)}
        className={css({
          ...numberStyle,
          border: 0,
          background: 'transparent',
          color: gw.muted,
          font: 'inherit',
          cursor: 'pointer',
          padding: '4px 0',
          '&:hover': { color: gw.text, textDecoration: 'underline' },
        })}
      >
        <PrivacyFilter>{format(numbers.spent, 'financial')}</PrivacyFilter>
      </button>
      <div style={{ ...numberStyle }}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '3px 10px',
            borderRadius: 999,
            background,
            color: foreground,
            fontWeight: 800,
            fontSize: 14,
          }}
        >
          {status === 'funded' && numbers.goal != null && <CheckIcon />}
          {status === 'underfunded' && <ClockIcon />}
          <PrivacyFilter>{format(numbers.balance, 'financial')}</PrivacyFilter>
        </span>
      </div>
    </>
  );
}

type AssignedInputProps = {
  value: number;
  label: string;
  onSave: (amount: number) => void;
};

function AssignedInput({ value, label, onSave }: AssignedInputProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    if (draft == null) return;
    const parsed = format.fromEdit(draft, value);
    setDraft(null);
    if (parsed != null && parsed !== value) {
      onSave(parsed);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      commit();
    } else if (event.key === 'Escape') {
      setDraft(null);
    }
  };

  if (draft != null) {
    return (
      <input
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- opened by the user's click
        autoFocus
        aria-label={t('Assigned to {{name}}', { name: label })}
        value={draft}
        onChange={event => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
        onFocus={event => event.target.select()}
        className={css({
          ...numberStyle,
          width: '100%',
          boxSizing: 'border-box',
          padding: '5px 8px',
          borderRadius: 8,
          border: `2px solid ${gw.gold}`,
          background: gw.surfaceRaised,
          color: gw.text,
          font: 'inherit',
          outline: 'none',
        })}
      />
    );
  }

  return (
    <button
      type="button"
      aria-label={t('Edit assigned for {{name}}', { name: label })}
      onClick={() => setDraft(format.forEdit(value))}
      className={css({
        ...numberStyle,
        border: '1px solid transparent',
        borderRadius: 8,
        padding: '5px 8px',
        background: 'transparent',
        color: value === 0 ? gw.muted : gw.text,
        font: 'inherit',
        cursor: 'text',
        '&:hover': { borderColor: gw.line, background: gw.surfaceRaised },
      })}
    >
      <PrivacyFilter>{format(value, 'financial')}</PrivacyFilter>
    </button>
  );
}

function Amount({
  children,
  style,
}: {
  children: string;
  style: CSSProperties;
}) {
  return (
    <div style={style}>
      <PrivacyFilter>{children}</PrivacyFilter>
    </div>
  );
}

type ToolbarButtonProps = {
  children: ReactNode;
  primary?: boolean;
  onPress: () => void;
};

function ToolbarButton({ children, primary, onPress }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={css({
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        minHeight: 36,
        padding: '0 12px',
        borderRadius: 10,
        border: 0,
        background: primary ? gw.gold : 'transparent',
        color: primary ? gw.onGold : gw.text,
        font: 'inherit',
        fontSize: 14,
        fontWeight: 700,
        cursor: 'pointer',
        '&:hover': { background: primary ? gw.goldHover : gw.tile },
      })}
    >
      {children}
    </button>
  );
}

export function PlusIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function UndoIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h11a5 5 0 010 10h-3" />
    </svg>
  );
}

export function ChevronDownIcon() {
  return (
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
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12l5 5L20 7" />
    </svg>
  );
}

function ClockIcon() {
  return (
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
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}
