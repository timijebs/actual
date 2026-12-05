import { useEffect, useRef, useState } from 'react';
import type {
  CSSProperties,
  DragEvent,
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

import {
  useReorderCategoryGroupMutation,
  useReorderCategoryMutation,
} from '#budget';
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
import { gw, scrollAreaStyle } from './tokens';
import { useSnoozed } from './useSnoozed';
import { useUpcoming } from './useUpcoming';
import type { Upcoming } from './useUpcoming';

type PlanTableProps = {
  months: string[];
  groups: CategoryGroupEntity[];
  collapsed: string[];
  filter: PlanFilter;
  onToggleGroup: (id: string) => void;
  onSetBudget: (month: string, categoryId: string, amount: number) => void;
  onShowActivity: (categoryId: string, month: string) => void;
  /** Compact rows hide progress bars and hints, like YNAB's compact view. */
  isCompact: boolean;
  selected: string[];
  onSelect: (categoryIds: string[], isSelected: boolean) => void;
  /** A click on the row itself: select just this one (or add it, with Ctrl). */
  onPickCategory: (categoryId: string, isAdditive: boolean) => void;
  /** The month Assign and the side cards work on. */
  activeMonth: string;
  onActivateMonth: (month: string) => void;
};

export function gridColumns(monthCount: number) {
  // Like YNAB, the category column gives the numbers room: names don't need
  // more than about a third of the width.
  return monthCount === 1
    ? 'minmax(240px, 1.15fr) minmax(330px, 1fr)'
    : 'minmax(220px, 1.5fr) repeat(2, minmax(240px, 1fr))';
}

/** Space between the category card and each month's card. */
const CARD_GAP = 12;
const CARD_RADIUS = 16;

/**
 * Every row is split into cards: the categories on the left, then one card
 * per month. Each cell paints its own card background, so the gaps between
 * columns show the page and the cards read as separate panels.
 */
const cellBase: CSSProperties = {
  boxSizing: 'border-box',
  alignSelf: 'stretch',
  display: 'flex',
  alignItems: 'center',
  minWidth: 0,
  background: 'var(--gw-row-bg)',
  borderBottom: `1px solid ${gw.line}`,
  boxShadow: 'var(--gw-drop, none)',
};

/** One month's three columns, as that month's card. */
function MonthBlock({
  isTight,
  children,
  style,
}: {
  /** Two months share the width, so each card packs its numbers closer. */
  isTight: boolean;
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        ...cellBase,
        display: 'grid',
        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
        columnGap: isTight ? 6 : 12,
        padding: isTight ? '6px 10px' : '6px 18px',
        fontSize: isTight ? 14 : undefined,
        // Each column is centred in its card, so the block sits evenly
        // from edge to edge in one- and two-month view.
        justifyItems: 'center',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** The category card's cell in a row. */
function CategoryCell({
  children,
  style,
  role,
}: {
  children: ReactNode;
  style?: CSSProperties;
  role?: 'rowheader' | 'columnheader';
}) {
  return (
    <div role={role} style={{ ...cellBase, padding: '6px 20px', ...style }}>
      {children}
    </div>
  );
}

// Row sizes follow YNAB's, so a typical plan fits on one screen.
function rowStyle(columns: string, background: string): CSSProperties {
  return {
    display: 'grid',
    gridTemplateColumns: columns,
    // Two months sit in separate cards; one month joins the category card.
    columnGap: 'var(--gw-card-gap)',
    fontSize: 14,
    // Cells read their background from here, so a row can change colour
    // (hover, selected) across all its cards at once.
    ['--gw-row-bg' as string]: background,
  };
}

const numberStyle: CSSProperties = {
  textAlign: 'right',
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
};

/** What is being dragged, and where it would land. */
type DragItem = { kind: 'category' | 'group'; id: string };
type DropSpot = {
  kind: 'category' | 'group';
  id: string;
  position: 'before' | 'after' | 'into';
};

type DragProps = {
  dragging: DragItem | null;
  drop: DropSpot | null;
  onDragStart: (item: DragItem) => void;
  onDragOver: (spot: DropSpot) => void;
  onDrop: () => void;
  onDragEnd: () => void;
};

function dropShadow(drop: DropSpot | null, kind: DropSpot['kind'], id: string) {
  if (!drop || drop.kind !== kind || drop.id !== id) return undefined;
  if (drop.position === 'into') return `inset 0 0 0 2px ${gw.gold}`;
  return drop.position === 'before'
    ? `inset 0 3px 0 0 ${gw.gold}`
    : `inset 0 -3px 0 0 ${gw.gold}`;
}

/** Top or bottom half of the row the pointer is over. */
function halfOf(event: DragEvent<HTMLElement>): 'before' | 'after' {
  const rect = event.currentTarget.getBoundingClientRect();
  return event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
}

export function PlanTable({
  months,
  groups,
  collapsed,
  filter,
  onToggleGroup,
  onSetBudget,
  onShowActivity,
  isCompact,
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
  const upcoming = useUpcoming(activeMonth);
  const reorderCategory = useReorderCategoryMutation();
  const reorderGroup = useReorderCategoryGroupMutation();
  const [dragging, setDragging] = useState<DragItem | null>(null);
  const [drop, setDrop] = useState<DropSpot | null>(null);

  const onDrop = () => {
    if (!dragging || !drop) return;
    if (dragging.kind === 'group' && drop.kind === 'group') {
      const others = groups.filter(group => group.id !== dragging.id);
      const index = others.findIndex(group => group.id === drop.id);
      const target =
        drop.position === 'before' ? others[index] : others[index + 1];
      reorderGroup.mutate({ id: dragging.id, targetId: target?.id ?? null });
    }
    if (dragging.kind === 'category') {
      const group =
        drop.kind === 'group'
          ? groups.find(each => each.id === drop.id)
          : groups.find(each =>
              (each.categories ?? []).some(category => category.id === drop.id),
            );
      if (group) {
        const others = (group.categories ?? []).filter(
          category => category.id !== dragging.id,
        );
        let target: CategoryEntity | undefined;
        if (drop.kind === 'group') {
          target = others[0];
        } else {
          const index = others.findIndex(category => category.id === drop.id);
          target =
            drop.position === 'before' ? others[index] : others[index + 1];
        }
        reorderCategory.mutate({
          id: dragging.id,
          groupId: group.id,
          targetId: target?.id ?? null,
        });
      }
    }
    setDragging(null);
    setDrop(null);
  };

  const drag: DragProps = {
    dragging,
    drop,
    onDragStart: setDragging,
    onDragOver: spot => {
      if (
        drop?.id !== spot.id ||
        drop.kind !== spot.kind ||
        drop.position !== spot.position
      ) {
        setDrop(spot);
      }
    },
    onDrop,
    onDragEnd: () => {
      setDragging(null);
      setDrop(null);
    },
  };

  // With one month, categories and numbers form a single card, like YNAB;
  // with two, each month gets its own card so the months are easy to tell
  // apart.
  const isJoined = months.length === 1;
  const topRadius = `${CARD_RADIUS}px ${CARD_RADIUS}px 0 0`;
  const bottomRadius = `0 0 ${CARD_RADIUS}px ${CARD_RADIUS}px`;
  const categoryTop = isJoined ? `${CARD_RADIUS}px 0 0 0` : topRadius;
  const categoryBottom = isJoined ? `0 0 0 ${CARD_RADIUS}px` : bottomRadius;
  const monthTop = isJoined ? `0 ${CARD_RADIUS}px 0 0` : topRadius;
  const monthBottom = isJoined ? `0 0 ${CARD_RADIUS}px 0` : bottomRadius;

  const isFiltered = filter !== 'all';

  return (
    <div
      style={{
        flex: '1 1 640px',
        minWidth: 0,
        overflow: 'auto',
        paddingBottom: 24,
        color: gw.text,
        ...scrollAreaStyle,
        ['--gw-card-gap' as string]: isJoined ? '0px' : `${CARD_GAP}px`,
      }}
      // While a filter is on, a group with no matching category disappears,
      // and a short note shows when nothing at all matches.
      className={
        isFiltered
          ? css({
              [`& [role="rowgroup"]:not(:has(> [role="row"] ~ [role="row"]))`]:
                { display: 'none' },
              [`&:has([role="rowgroup"] > [role="row"] ~ [role="row"]) .gw-no-matches`]:
                // The row's grid display is inline, so this must win.
                { display: 'none !important' },
            })
          : undefined
      }
    >
      {/* The column headings stay in view while the categories scroll. */}
      <div
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 2,
          background: gw.page,
        }}
      >
        {/* With two months, each month card carries a heading you click to
          make it the month Assign, the filters and the side pane work on. */}
        {months.length > 1 && (
          <div style={rowStyle(columns, gw.surface)}>
            <div />
            {months.map(month => (
              <div
                key={month}
                style={{
                  ...cellBase,
                  padding: '8px 12px 6px',
                  borderRadius: topRadius,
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
                    padding: '5px 0',
                    borderRadius: 8,
                    border: `2px solid ${month === activeMonth ? gw.gold : 'transparent'}`,
                    font: 'inherit',
                    fontSize: 14,
                    fontWeight: 600,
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
        )}

        <div
          role="row"
          style={{
            ...rowStyle(columns, gw.surface),
            fontSize: 12,
            fontWeight: 600,
            letterSpacing: '0.07em',
            textTransform: 'uppercase',
            color: gw.muted,
          }}
        >
          <CategoryCell
            role="columnheader"
            style={{ gap: 12, borderRadius: categoryTop, minHeight: 40 }}
          >
            <span style={{ width: 16, flexShrink: 0 }} />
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
          </CategoryCell>
          {months.map(month => (
            <MonthBlock
              key={month}
              isTight={months.length > 1}
              style={
                months.length === 1
                  ? { borderRadius: monthTop, fontSize: 12 }
                  : { fontSize: 11, letterSpacing: '0.04em' }
              }
            >
              <MonthHeaders />
            </MonthBlock>
          ))}
        </div>
      </div>

      {groups.map(group => {
        // A filter looks through every group, collapsed or not.
        const isCollapsed = !isFiltered && collapsed.includes(group.id);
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
              drag={drag}
            />
            {!isCollapsed &&
              categories.map(category => (
                <SheetNameProvider
                  key={category.id}
                  name={monthUtils.sheetForMonth(activeMonth)}
                >
                  <CategoryRow
                    category={category}
                    months={months}
                    activeMonth={activeMonth}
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
                    drag={drag}
                    upcoming={upcoming.get(category.id)}
                  />
                </SheetNameProvider>
              ))}
          </div>
        );
      })}

      {isFiltered && (
        <div className="gw-no-matches" style={rowStyle(columns, gw.surface)}>
          <CategoryCell style={{ color: gw.muted, padding: '14px 20px' }}>
            <Trans>No categories match this filter in this month.</Trans>
          </CategoryCell>
          {months.map(month => (
            <div key={month} style={cellBase} />
          ))}
        </div>
      )}

      <div style={rowStyle(columns, gw.surface)}>
        <CategoryCell
          style={{
            display: 'block',
            padding: 0,
            borderBottom: 0,
            borderRadius: categoryBottom,
            minHeight: 14,
          }}
        >
          <HiddenCategories />
        </CategoryCell>
        {months.map(month => (
          <div
            key={month}
            style={{
              ...cellBase,
              borderBottom: 0,
              borderRadius: monthBottom,
              minHeight: 14,
            }}
          />
        ))}
      </div>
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
  drag: DragProps;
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
  drag,
}: GroupRowProps) {
  const { t } = useTranslation();
  const selectedCount = categoryIds.filter(id => selected.includes(id)).length;
  return (
    <div
      role="row"
      style={{
        ...rowStyle(columns, gw.surfaceRaised),
        fontWeight: 600,
        ['--gw-drop' as string]: dropShadow(drag.drop, 'group', group.id),
      }}
      className={css({
        '&:hover .gw-add-category, &:hover .gw-grip': { opacity: 1 },
      })}
      onDragOver={event => {
        if (!drag.dragging) return;
        event.preventDefault();
        drag.onDragOver({
          kind: 'group',
          id: group.id,
          position: drag.dragging.kind === 'group' ? halfOf(event) : 'into',
        });
      }}
      onDrop={event => {
        event.preventDefault();
        drag.onDrop();
      }}
    >
      <CategoryCell style={{ gap: 8, paddingLeft: 4 }}>
        <DragHandle
          label={t('Drag {{name}} to reorder', { name: group.name })}
          onStart={() => drag.onDragStart({ kind: 'group', id: group.id })}
          onEnd={drag.onDragEnd}
        />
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
            minHeight: 26,
            padding: 0,
            border: 0,
            background: 'transparent',
            color: gw.muted,
            font: 'inherit',
            cursor: 'pointer',
          })}
        >
          <span
            style={{
              display: 'flex',
              transform:
                isCollapsed || !hasCategories ? 'rotate(-90deg)' : undefined,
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
          <span style={{ fontSize: 15 }}>{group.name}</span>
        </EditNameMenu>
        <AddCategoryButton group={group} />
      </CategoryCell>
      {months.map(month => (
        <SheetNameProvider key={month} name={monthUtils.sheetForMonth(month)}>
          <MonthBlock isTight={months.length > 1}>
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
  /** Bars, hints and filters follow this month, like Assign does. */
  activeMonth: string;
  drag: DragProps;
  columns: string;
  filter: PlanFilter;
  onSetBudget: (month: string, categoryId: string, amount: number) => void;
  onShowActivity: (categoryId: string, month: string) => void;
  isSelected: boolean;
  onSelect: (isSelected: boolean) => void;
  onPick: (isAdditive: boolean) => void;
  /** Scheduled transactions still to come this month in the category. */
  upcoming?: Upcoming[];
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
  overspent: gw.overspent,
  empty: gw.zero,
};

function CategoryRow({
  category,
  months,
  columns,
  filter,
  onSetBudget,
  onShowActivity,
  activeMonth,
  isCompact,
  isSelected,
  onSelect,
  onPick,
  drag,
  upcoming,
}: CategoryRowProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const numbers = useCategoryNumbers(category.id, activeMonth);
  const snooze = useSnoozed(activeMonth);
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
  } else if (upcoming && upcoming.length > 0) {
    // Like YNAB: bills scheduled for later this month, so they don't surprise.
    hint = t('{{amount}} upcoming', {
      amount: format(
        -upcoming.reduce((sum, item) => sum + item.amount, 0),
        'financial',
      ),
    });
    hintColour = gw.lilac;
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
      onDragOver={event => {
        if (drag.dragging?.kind !== 'category') return;
        event.preventDefault();
        drag.onDragOver({
          kind: 'category',
          id: category.id,
          position: halfOf(event),
        });
      }}
      onDrop={event => {
        event.preventDefault();
        drag.onDrop();
      }}
      style={{
        ...rowStyle(columns, isSelected ? gw.rowSelected : gw.surface),
        ['--gw-drop' as string]: dropShadow(drag.drop, 'category', category.id),
      }}
      className={css({
        cursor: 'pointer',
        // The row's colour is an inline variable, so hover must override it.
        '&:hover': {
          '--gw-row-bg': `${isSelected ? gw.rowSelected : gw.rowHover} !important`,
        },
        '&:hover .gw-snooze, & .gw-snooze:focus-visible, &:hover .gw-grip': {
          opacity: 1,
        },
        // Like YNAB, the Assigned amount shows as a field you can type in
        // when you point at or pick the row.
        '&:hover .gw-assigned, &[aria-selected="true"] .gw-assigned': {
          borderColor: gw.line,
          background: gw.surfaceRaised,
        },
      })}
    >
      <CategoryCell role="rowheader" style={{ gap: 12, paddingLeft: 4 }}>
        <DragHandle
          label={t('Drag {{name}} to reorder', { name: label })}
          onStart={() =>
            drag.onDragStart({ kind: 'category', id: category.id })
          }
          onEnd={drag.onDragEnd}
        />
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
                fontWeight: 500,
                minWidth: 0,
              }}
            >
              <EditNameMenu kind="category" category={category}>
                {emoji && (
                  <span
                    aria-hidden="true"
                    style={{ fontSize: 16, lineHeight: 1 }}
                  >
                    {emoji}
                  </span>
                )}
                <span
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    fontWeight: 500,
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
                    fontWeight: 500,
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
      </CategoryCell>
      {months.map(month => (
        <SheetNameProvider key={month} name={monthUtils.sheetForMonth(month)}>
          <MonthBlock isTight={months.length > 1}>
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
  overspent: [gw.overspent, gw.white],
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
            fontWeight: 600,
            fontSize: 14,
          })}
        >
          {snoozed && status !== 'overspent' && <SnoozeIcon />}
          {!snoozed && status === 'funded' && numbers.goal != null && (
            <CircleCheckIcon />
          )}
          {status === 'underfunded' && <ProgressIcon progress={progress} />}
          {status === 'overspent' && <AlertIcon cutout={background} />}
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

type PlanToolbarProps = {
  activeMonth: string;
  isCompact: boolean;
  onAddGroup: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleCompact: () => void;
};

/**
 * The Plan's actions. They sit on the filter line, above the cards, so the
 * category card keeps its width for names.
 */
export function PlanToolbar({
  activeMonth,
  isCompact,
  onAddGroup,
  onUndo,
  onRedo,
  onToggleCompact,
}: PlanToolbarProps) {
  const { t } = useTranslation();
  return (
    <div
      role="toolbar"
      aria-label={t('Plan actions')}
      style={{
        display: 'flex',
        gap: 4,
        alignItems: 'center',
        flexWrap: 'wrap',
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
        {isCompact ? <Trans>Expanded view</Trans> : <Trans>Compact view</Trans>}
      </ToolbarButton>
    </div>
  );
}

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
        fontWeight: 500,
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

/**
 * Overspent: a solid disc with the "!" cut out of it, so it stays clear at
 * pill size instead of a thin, cramped outline.
 */
function AlertIcon({ cutout }: { cutout: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="8" fill="currentColor" />
      <rect x="7" y="3.5" width="2" height="5.5" rx="1" fill={cutout} />
      <circle cx="8" cy="11.6" r="1.15" fill={cutout} />
    </svg>
  );
}

/** Six dots: grab here to drag a row somewhere else, like YNAB. */
function DragHandle({
  label,
  onStart,
  onEnd,
}: {
  label: string;
  onStart: () => void;
  onEnd: () => void;
}) {
  return (
    <span
      draggable
      role="img"
      aria-label={label}
      title={label}
      onDragStart={event => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', label);
        const row = event.currentTarget.closest('[role="row"]');
        if (row instanceof HTMLElement) {
          event.dataTransfer.setDragImage(row, 24, 18);
        }
        onStart();
      }}
      onDragEnd={onEnd}
      className={`gw-grip ${css({
        display: 'grid',
        placeItems: 'center',
        flexShrink: 0,
        width: 16,
        height: 24,
        color: gw.muted,
        cursor: 'grab',
        opacity: 0,
        '&:active': { cursor: 'grabbing' },
      })}`}
    >
      <svg width="8" height="14" viewBox="0 0 8 14" aria-hidden="true">
        {[2, 7, 12].map(y => (
          <g key={y} fill="currentColor">
            <circle cx="2" cy={y} r="1.3" />
            <circle cx="6" cy={y} r="1.3" />
          </g>
        ))}
      </svg>
    </span>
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
        // YNAB-sized: small enough to sit quietly beside the names.
        width: 14,
        height: 14,
        margin: 0,
        borderRadius: 3,
        border: `1.5px solid ${gw.muted}`,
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
          width: 3,
          height: 7,
          marginTop: -2,
          border: `solid ${gw.onGold}`,
          borderWidth: '0 2px 2px 0',
          transform: 'rotate(45deg)',
        },
        '&:indeterminate::after': {
          content: '""',
          width: 7,
          height: 2,
          borderRadius: 1,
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
