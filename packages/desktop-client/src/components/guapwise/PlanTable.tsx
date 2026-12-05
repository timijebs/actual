import { useEffect, useRef, useState } from 'react';
import type {
  CSSProperties,
  KeyboardEvent,
  MouseEvent,
  ReactNode,
} from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Popover } from '@actual-app/components/popover';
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

import { ActivityPopover } from './ActivityPopover';
import { AddCategoryButton, EditNameMenu } from './EditNameMenu';
import { HiddenCategories } from './HiddenCategories';
import { MoveMoney } from './MoveMoney';
import { describeCategory, matchesFilter, splitEmoji } from './planUtils';
import type { CategoryNumbers, CategoryStatus, PlanFilter } from './planUtils';
import { RecentMoves } from './RecentMoves';
import { gw } from './tokens';
import { useSnoozed } from './useSnoozed';

type PlanTableProps = {
  months: string[];
  groups: CategoryGroupEntity[];
  collapsed: string[];
  filter: PlanFilter;
  onToggleGroup: (id: string) => void;
  onSetBudget: (month: string, categoryId: string, amount: number) => void;
  onShowActivity: (categoryId: string, month: string) => void;
  onAddGroup: () => void;
  /** Compact rows hide progress bars and hints, like YNAB's compact view. */
  isCompact: boolean;
  onToggleCompact: () => void;
  onUndo: () => void;
  onRedo: () => void;
  selected: string[];
  onSelect: (categoryIds: string[], isSelected: boolean) => void;
  /** A click on the row itself: select just this one (or add it, with Ctrl). */
  onPickCategory: (categoryId: string, isAdditive: boolean) => void;
  /** The month Assign and the side cards work on. */
  activeMonth: string;
  onActivateMonth: (month: string) => void;
};

export function gridColumns(monthCount: number) {
  const name = monthCount === 1 ? 'minmax(240px, 3fr)' : 'minmax(200px, 1.6fr)';
  return `${name} repeat(${monthCount}, minmax(${monthCount === 1 ? 252 : 228}px, 1fr))`;
}

/**
 * With several months shown, each month gets the same soft panel with a
 * line on its left, so the months mirror each other. The cell stretches over the row's
 * padding, and over its right edge on the last month, so the shading runs
 * end to end.
 */
function monthEdgeStyle(
  index: number,
  monthCount: number,
  padY: number,
): CSSProperties {
  if (monthCount < 2) return {};
  // Each month is an identical panel: it reaches halfway into the gap on
  // both sides, so panels meet with no seam, and has the same space inside
  // on the left and right. Alternating shades tell the months apart.
  return {
    alignSelf: 'stretch',
    margin: `-${padY}px -${MONTH_GAP / 2}px`,
    padding: `${padY}px ${MONTH_GAP / 2 + 12}px`,
    background: index % 2 === 0 ? gw.monthTintSoft : gw.monthTint,
  };
}

/** With several months, rows end where the last month's panel ends. */
function rowPaddingRight(monthCount: number) {
  return monthCount > 1 ? MONTH_GAP / 2 : 20;
}

/** One month's three columns. */
function MonthBlock({
  index,
  monthCount,
  children,
}: {
  index: number;
  monthCount: number;
  children: ReactNode;
}) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
        columnGap: 12,
        alignItems: 'center',
        alignSelf: 'stretch',
        // With several months, centre each column's content so every month
        // panel looks balanced from edge to edge.
        justifyItems: monthCount > 1 ? 'center' : undefined,
        ...monthEdgeStyle(index, monthCount, 6),
      }}
    >
      {children}
    </div>
  );
}

// Row sizes follow YNAB's, so a typical plan fits on one screen.
const MONTH_GAP = 16;

const rowBase: CSSProperties = {
  display: 'grid',
  alignItems: 'center',
  columnGap: MONTH_GAP,
  padding: '6px 20px',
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
  isCompact,
  onToggleCompact,
  onUndo,
  onRedo,
  selected,
  onSelect,
  onPickCategory,
  activeMonth,
  onActivateMonth,
}: PlanTableProps) {
  const { t } = useTranslation();
  const columns = gridColumns(months.length);
  const visibleIds = groups.flatMap(group =>
    (group.categories ?? [])
      .filter(category => !category.hidden)
      .map(category => category.id),
  );
  const selectedCount = visibleIds.filter(id => selected.includes(id)).length;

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
        style={{
          ...rowBase,
          gridTemplateColumns: columns,
          padding: '4px 20px',
          paddingRight: rowPaddingRight(months.length),
          background: gw.surfaceRaised,
          borderBottom: `1px solid ${gw.line}`,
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
            // Buttons have their own padding; pull them back to the edge.
            marginLeft: -8,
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
          <RecentMoves month={activeMonth} />
          <ToolbarButton onPress={onToggleCompact}>
            <span aria-hidden="true" style={{ display: 'flex' }}>
              {isCompact ? <ExpandIcon /> : <CompactIcon />}
            </span>
            {isCompact ? (
              <Trans>Expanded view</Trans>
            ) : (
              <Trans>Compact view</Trans>
            )}
          </ToolbarButton>
        </div>
        {months.length > 1 &&
          months.map(month => (
            <div
              key={month}
              style={{
                display: 'flex',
                alignItems: 'center',
                ...monthEdgeStyle(months.indexOf(month), months.length, 4),
              }}
            >
              <button
                type="button"
                aria-pressed={month === activeMonth}
                title={t('Make {{month}} the month Assign works on', {
                  month: monthUtils.format(month, 'MMMM'),
                })}
                onClick={() => onActivateMonth(month)}
                className={css({
                  flex: 1,
                  textAlign: 'center',
                  padding: '6px 0',
                  borderRadius: 8,
                  border: `2px solid ${month === activeMonth ? gw.gold : 'transparent'}`,
                  font: 'inherit',
                  fontSize: 14,
                  fontWeight: 800,
                  cursor: 'pointer',
                  background: month === activeMonth ? gw.goldSoft : gw.tile,
                  color: month === activeMonth ? gw.gold : gw.muted,
                  '&:hover': {
                    color: month === activeMonth ? gw.gold : gw.text,
                  },
                })}
              >
                {monthUtils.format(month, 'MMMM yyyy')}
              </button>
            </div>
          ))}
      </div>

      <div
        role="row"
        style={{
          ...rowBase,
          gridTemplateColumns: columns,
          paddingRight: rowPaddingRight(months.length),
          fontSize: 12,
          fontWeight: 800,
          letterSpacing: '0.07em',
          textTransform: 'uppercase',
          color: gw.muted,
          borderBottom: `1px solid ${gw.line}`,
        }}
      >
        <div
          role="columnheader"
          style={{ display: 'flex', alignItems: 'center', gap: 12 }}
        >
          <SelectBox
            label={t('Select all categories')}
            isChecked={
              visibleIds.length > 0 && selectedCount === visibleIds.length
            }
            isIndeterminate={
              selectedCount > 0 && selectedCount < visibleIds.length
            }
            onChange={isSelected => onSelect(visibleIds, isSelected)}
          />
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
              categoryIds={categories.map(category => category.id)}
              selected={selected}
              onSelect={onSelect}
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
                    isCompact={isCompact}
                    isSelected={selected.includes(category.id)}
                    onSelect={isSelected => onSelect([category.id], isSelected)}
                    onPick={isAdditive =>
                      onPickCategory(category.id, isAdditive)
                    }
                  />
                </SheetNameProvider>
              ))}
          </div>
        );
      })}
      <HiddenCategories />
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
  categoryIds: string[];
  selected: string[];
  onSelect: (categoryIds: string[], isSelected: boolean) => void;
};

function GroupRow({
  group,
  months,
  columns,
  isCollapsed,
  hasCategories,
  onToggle,
  categoryIds,
  selected,
  onSelect,
}: GroupRowProps) {
  const { t } = useTranslation();
  const selectedCount = categoryIds.filter(id => selected.includes(id)).length;
  return (
    <div
      role="row"
      style={{
        ...rowBase,
        gridTemplateColumns: columns,
        paddingRight: rowPaddingRight(months.length),
        background: gw.surfaceRaised,
        fontWeight: 800,
        borderBottom: `1px solid ${gw.line}`,
      }}
      className={css({ '&:hover .gw-add-category': { opacity: 1 } })}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
            minHeight: 26,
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
        </button>
        <SelectBox
          label={t('Select {{name}}', { name: group.name })}
          isChecked={
            categoryIds.length > 0 && selectedCount === categoryIds.length
          }
          isIndeterminate={
            selectedCount > 0 && selectedCount < categoryIds.length
          }
          isDisabled={categoryIds.length === 0}
          onChange={isSelected => onSelect(categoryIds, isSelected)}
        />
        <EditNameMenu kind="group" group={group}>
          <span style={{ fontSize: 16 }}>{group.name}</span>
        </EditNameMenu>
        <AddCategoryButton group={group} />
      </div>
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
  isCompact: boolean;
  category: CategoryEntity;
  months: string[];
  columns: string;
  filter: PlanFilter;
  onSetBudget: (month: string, categoryId: string, amount: number) => void;
  onShowActivity: (categoryId: string, month: string) => void;
  isSelected: boolean;
  onSelect: (isSelected: boolean) => void;
  onPick: (isAdditive: boolean) => void;
};

/**
 * Clicks on the row's empty space pick the category, as in YNAB. Clicks on
 * its buttons and inputs, or inside pop-ups opened from it, do not.
 */
function isRowBackgroundClick(event: MouseEvent<HTMLElement>) {
  const target = event.target;
  if (!(target instanceof Element)) return false;
  if (!event.currentTarget.contains(target)) return false;
  return !target.closest('button, input, a, label');
}

function useCategoryNumbers(
  categoryId: string,
  month: string,
): CategoryNumbers {
  const snoozed = useSnoozed(month);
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
    isSnoozed: snoozed.ids.includes(categoryId),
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
  isCompact,
  isSelected,
  onSelect,
  onPick,
}: CategoryRowProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const numbers = useCategoryNumbers(category.id, months[0]);
  const snooze = useSnoozed(months[0]);
  const { status, progress, need, outflow, snoozed } = describeCategory(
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
  } else if (snoozed) {
    hint = t('Snoozed');
    hintColour = gw.lilac;
  } else if (status === 'funded' && outflow > 0) {
    hint = t('Spent {{spent}} of {{assigned}}', {
      spent: format(outflow, 'financial'),
      assigned: format(numbers.budgeted, 'financial'),
    });
  } else if (status === 'funded' && numbers.goal != null) {
    hint = t('Funded');
  }

  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a mouse shortcut; the row's checkbox does the same from the keyboard
    <div
      role="row"
      aria-selected={isSelected}
      onClick={event => {
        if (isRowBackgroundClick(event)) {
          onPick(event.metaKey || event.ctrlKey || event.shiftKey);
        }
      }}
      className={css({
        ...rowBase,
        gridTemplateColumns: columns,
        paddingRight: rowPaddingRight(months.length),
        borderBottom: `1px solid ${gw.line}`,
        cursor: 'pointer',
        background: isSelected ? gw.rowSelected : undefined,
        '&:hover': { background: isSelected ? gw.rowSelected : gw.rowHover },
        '&:hover .gw-snooze, & .gw-snooze:focus-visible': { opacity: 1 },
        // Like YNAB, the Assigned amount shows as a field you can type in
        // when you point at or pick the row.
        '&:hover .gw-assigned, &[aria-selected="true"] .gw-assigned': {
          borderColor: gw.line,
          background: gw.surfaceRaised,
        },
      })}
    >
      <div
        role="rowheader"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          paddingLeft: 22,
          minWidth: 0,
        }}
      >
        <SelectBox
          label={t('Select {{name}}', { name: label })}
          isChecked={isSelected}
          onChange={onSelect}
        />
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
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
              <EditNameMenu kind="category" category={category}>
                {emoji && (
                  <span
                    aria-hidden="true"
                    style={{ fontSize: 18, lineHeight: 1 }}
                  >
                    {emoji}
                  </span>
                )}
                <span
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    fontWeight: 600,
                  }}
                >
                  {label}
                </span>
              </EditNameMenu>
              {numbers.goal != null && numbers.goal > 0 && (
                <button
                  type="button"
                  aria-pressed={snoozed}
                  aria-label={
                    snoozed
                      ? t('Unsnooze target for {{name}}', { name: label })
                      : t('Snooze target for {{name}} this month', {
                          name: label,
                        })
                  }
                  title={
                    snoozed ? t('Unsnooze target') : t('Snooze this month')
                  }
                  onClick={() => snooze.toggle(category.id)}
                  className={`gw-snooze ${css({
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                    width: 26,
                    height: 26,
                    padding: 0,
                    borderRadius: 8,
                    border: 0,
                    background: snoozed ? gw.tile : 'transparent',
                    color: snoozed ? gw.lilac : gw.muted,
                    cursor: 'pointer',
                    opacity: snoozed ? 1 : 0,
                    '&:hover': { background: gw.tile, color: gw.lilac },
                  })}`}
                >
                  <SnoozeIcon />
                </button>
              )}
            </span>
            {hint && months.length === 1 && !isCompact && (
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
          {!isCompact && (
            <div
              role="progressbar"
              aria-label={t('{{name}} progress', { name: label })}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              style={{
                height: 4,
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
          )}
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
  const { t } = useTranslation();
  const format = useFormat();
  const numbers = useCategoryNumbers(category.id, month);
  const { status, progress, snoozed } = describeCategory(
    numbers,
    format.currency.decimalPlaces,
  );
  const [background, foreground] = pillColours[status];
  const activityRef = useRef<HTMLButtonElement>(null);
  const [isActivityOpen, setIsActivityOpen] = useState(false);
  const moveRef = useRef<HTMLButtonElement>(null);
  const [isMoveOpen, setIsMoveOpen] = useState(false);

  return (
    <>
      <AssignedInput
        value={numbers.budgeted}
        label={category.name}
        onSave={amount => onSetBudget(month, category.id, amount)}
      />
      <ActivityPopover
        triggerRef={activityRef}
        isOpen={isActivityOpen}
        onClose={() => setIsActivityOpen(false)}
        categoryId={category.id}
        categoryName={category.name}
        month={month}
        onViewAll={() => {
          setIsActivityOpen(false);
          onShowActivity(category.id, month);
        }}
      />
      <button
        ref={activityRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isActivityOpen}
        onClick={() => setIsActivityOpen(true)}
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
        <button
          ref={moveRef}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={isMoveOpen}
          aria-label={t('Move money for {{name}}', { name: category.name })}
          onClick={() => setIsMoveOpen(true)}
          className={css({
            border: 0,
            font: 'inherit',
            cursor: 'pointer',
            '&:hover': { filter: 'brightness(1.12)' },
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '3px 10px',
            borderRadius: 999,
            background,
            color: foreground,
            fontWeight: 800,
            fontSize: 14,
          })}
        >
          {snoozed && status !== 'overspent' && <SnoozeIcon />}
          {!snoozed && status === 'funded' && numbers.goal != null && (
            <CircleCheckIcon />
          )}
          {status === 'underfunded' && <ProgressIcon progress={progress} />}
          {status === 'overspent' && <AlertIcon />}
          <PrivacyFilter>{format(numbers.balance, 'financial')}</PrivacyFilter>
        </button>
        <Popover
          triggerRef={moveRef}
          isOpen={isMoveOpen}
          onOpenChange={setIsMoveOpen}
          placement="bottom end"
          style={{
            padding: 14,
            width: 300,
            background: gw.surface,
            border: `1px solid ${gw.line}`,
            borderRadius: 14,
          }}
        >
          <MoveMoney
            month={month}
            categoryId={category.id}
            balance={numbers.balance}
            onDone={() => setIsMoveOpen(false)}
          />
        </Popover>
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
      className={`gw-assigned ${css({
        ...numberStyle,
        border: '1px solid transparent',
        borderRadius: 8,
        padding: '5px 8px',
        background: 'transparent',
        color: value === 0 ? gw.muted : gw.text,
        font: 'inherit',
        cursor: 'text',
        '&:hover': { borderColor: gw.gold, background: gw.surfaceRaised },
      })}`}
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
        minHeight: 30,
        padding: '0 10px',
        borderRadius: 8,
        border: 0,
        background: 'transparent',
        color: primary ? gw.gold : gw.text,
        font: 'inherit',
        fontSize: 14,
        fontWeight: 700,
        cursor: 'pointer',
        '&:hover': { background: gw.tile },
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

/** "zz": the target is snoozed for this month. */
function SnoozeIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 11h7l-7 9h7" />
      <path d="M14 4h7l-7 8h7" />
    </svg>
  );
}

/** A check inside a ring: the target for this month is met. */
function CircleCheckIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="M7.5 12.5l3 3 6-6.5" />
    </svg>
  );
}

/** A ring that fills up like a pie as the target gets funded. */
function ProgressIcon({ progress }: { progress: number }) {
  const angle = (Math.min(99.9, Math.max(0, progress)) / 100) * 2 * Math.PI;
  const x = 12 + 6 * Math.sin(angle);
  const y = 12 - 6 * Math.cos(angle);
  const largeArc = progress > 50 ? 1 : 0;
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="9.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
      />
      {progress > 0 && (
        <path
          d={`M12 12 L12 6 A6 6 0 ${largeArc} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`}
          fill="currentColor"
        />
      )}
    </svg>
  );
}

/** Overspent: money needs to be moved in to cover it. */
function AlertIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 7v6" />
      <path d="M12 16.5v.5" />
    </svg>
  );
}

type SelectBoxProps = {
  label: string;
  isChecked: boolean;
  isIndeterminate?: boolean;
  isDisabled?: boolean;
  onChange: (isChecked: boolean) => void;
};

function SelectBox({
  label,
  isChecked,
  isIndeterminate = false,
  isDisabled = false,
  onChange,
}: SelectBoxProps) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = isIndeterminate;
  }, [isIndeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      checked={isChecked}
      disabled={isDisabled}
      onChange={event => onChange(event.target.checked)}
      className={css({
        appearance: 'none',
        flexShrink: 0,
        display: 'grid',
        placeItems: 'center',
        width: 18,
        height: 18,
        margin: 0,
        borderRadius: 5,
        border: `2px solid ${gw.muted}`,
        background: 'transparent',
        cursor: 'pointer',
        '&:hover:not(:disabled)': { borderColor: gw.gold },
        '&:focus-visible': {
          outline: `2px solid ${gw.lilac}`,
          outlineOffset: 2,
        },
        '&:checked, &:indeterminate': {
          borderColor: gw.gold,
          background: gw.gold,
        },
        // The tick (or dash) is drawn with a rotated border on a pseudo-element.
        '&:checked::after': {
          content: '""',
          width: 4,
          height: 9,
          marginTop: -2,
          border: `solid ${gw.onGold}`,
          borderWidth: '0 2.5px 2.5px 0',
          transform: 'rotate(45deg)',
        },
        '&:indeterminate::after': {
          content: '""',
          width: 9,
          height: 2.5,
          borderRadius: 2,
          background: gw.onGold,
        },
        '&:disabled': { opacity: 0.35, cursor: 'default' },
      })}
    />
  );
}

function CompactIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path
        d="M3 5h10M3 8h10M3 11h10"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ExpandIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <rect
        x="3"
        y="3"
        width="10"
        height="4"
        rx="1"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="3"
        y="9"
        width="10"
        height="4"
        rx="1"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  );
}
