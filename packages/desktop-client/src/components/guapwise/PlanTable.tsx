import { Fragment, useEffect, useRef, useState } from 'react';
import type {
  CSSProperties,
  DragEvent,
  KeyboardEvent,
  MouseEvent,
  ReactNode,
} from 'react';
import { Trans, useTranslation } from 'react-i18next';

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
import type { UseFormatResult } from '#hooks/useFormat';
import { SheetNameProvider } from '#hooks/useSheetName';
import { envelopeBudget } from '#spreadsheet/bindings';

import { ActivityPopover } from './ActivityPopover';
import { AccountChips } from './CategoryAccounts';
import { categoryHint, hintColours } from './categoryHint';
import {
  AddCategoryButton,
  AddGroupButton,
  EditNameMenu,
} from './EditNameMenu';
import { GwPopover } from './GwPopover';
import { HiddenCategories } from './HiddenCategories';
import { IconTile } from './IconTile';
import { LoanLinkChip } from './LoanPanel';
import { MoveMoney } from './MoveMoney';
import { PhoneIcon } from './phone/icons';
import { CategoryRing } from './phone/ui';
import { describeCategory, matchesFilter, splitEmoji } from './planUtils';
import type { CategoryNumbers, CategoryStatus, PlanFilter } from './planUtils';
import { RecentMoves } from './RecentMoves';
import {
  gw,
  PLAN_TAB_ROW_HEIGHT,
  rightAlignedPrivacy,
  scrollAreaClass,
} from './tokens';
import { usePayInNMonth } from './usePayInNMonth';
import { useSnoozed } from './useSnoozed';
import { evaluateFor, useTarget } from './useTarget';
import { useUndoAvailability } from './useUndoAvailability';
import { useUpcoming } from './useUpcoming';
import type { Upcoming } from './useUpcoming';

type PlanTableProps = {
  months: string[];
  groups: CategoryGroupEntity[];
  collapsed: string[];
  filter: PlanFilter;
  onToggleGroup: (id: string) => void;
  /** Collapses every group, or opens them all when they're all collapsed. */
  onToggleAllGroups: () => void;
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
  /** Months picked for Quick fill (both, in two-month view). */
  activeMonths?: string[];
  onActivateMonth: (month: string, isAdditive: boolean) => void;
  /** The filter chips, on the line where each month's tab sticks up. */
  filterBar: ReactNode;
  /** Category group, Undo, Redo and the rest, just above Category. */
};

/** Space between the two cards in two-month view. */
const CARD_GAP = 12;
const CARD_RADIUS = 18;

export function gridColumns(monthCount: number) {
  // Like YNAB, the category column gives the numbers room: names don't need
  // more than about a third of the width. With two months, the first month
  // shares the category card and the second gets a card of its own.
  return monthCount === 1
    ? 'var(--gw-columns, minmax(240px, 1.2fr) minmax(330px, 1fr))'
    : `var(--gw-columns, minmax(200px, 1.1fr) minmax(240px, 1fr) ${CARD_GAP}px minmax(240px, 1fr))`;
}

/**
 * In a small window the numbers that matter stay in view: Spent makes room
 * for Assigned and Available (the side pane still has it).
 */
function narrowColumns(monthCount: number) {
  return {
    [`@container (max-width: ${monthCount === 1 ? 570 : 690}px)`]: {
      '& > *': {
        '--gw-columns':
          monthCount === 1
            ? 'minmax(170px, 1fr) minmax(210px, 1fr)'
            : `minmax(150px, 1fr) minmax(170px, 1fr) ${CARD_GAP}px minmax(170px, 1fr)`,
        '--gw-numbers': 'minmax(0, 1fr) minmax(0, 1.1fr)',
      },
      // The rows set their display themselves, so this must win.
      '& .gw-roomy-only': { display: 'none !important' },
      // Names get the room of the buttons that only show under the mouse.
      '@media (hover: hover)': {
        [`&:not([data-selecting="true"]) [role="row"]:not(:hover):not(:focus-within) :is(.gw-pick-all, .gw-add-category, .gw-edit-name):not([aria-expanded="true"])`]:
          { display: 'none' },
      },
    },
  };
}

/**
 * Rows have fixed heights, so nothing shifts when a month has more hints,
 * an icon appears or an amount is being typed.
 */
const ROW_HEIGHT = 52;
const COMPACT_ROW_HEIGHT = 36;
const GROUP_ROW_HEIGHT = 40;
const HEADER_ROW_HEIGHT = 34;
/** The space under a group's card, before the next group's name. */
const GROUP_GAP = 6;
/** The column with a category's ring; chevrons sit in it too. */
const RING_SIZE = 36;
const COMPACT_RING_SIZE = 24;
const TAB_ROW_HEIGHT = PLAN_TAB_ROW_HEIGHT;
/** A month's tab: as tall as a filter chip plus the space under it. */
const TAB_HEIGHT = 36;

/**
 * Row lines and row colours stop a little short of each card's edges, with
 * rounded ends.
 */
const INSET = 6;
const TILE_RADIUS = 12;

/** Where a cell sits in its card: the first cell, the last, or both. */
type Edge = { isStart: boolean; isEnd: boolean };
const CATEGORY_EDGE: Edge = { isStart: true, isEnd: false };

/**
 * Every row is split into cells that paint their card's background. The
 * row's own colour (group, hover, selected) and its line are drawn inset,
 * on a layer under the content.
 */
const cellClass = css({
  boxSizing: 'border-box',
  alignSelf: 'stretch',
  display: 'flex',
  alignItems: 'center',
  minWidth: 0,
  position: 'relative',
  isolation: 'isolate',
  // Group names and headings sit on the page itself, categories on a card.
  background: `var(--gw-card, ${gw.surface})`,
  '&::before': {
    content: '""',
    position: 'absolute',
    zIndex: -1,
    top: 0,
    bottom: 0,
    left: 'var(--gw-inset-l)',
    right: 'var(--gw-inset-r)',
    // Each corner can be squared on its own, so selected rows that touch
    // join into one block.
    borderRadius:
      'var(--gw-join-tl, var(--gw-radius-l)) var(--gw-join-tr, var(--gw-radius-r)) var(--gw-join-br, var(--gw-radius-r)) var(--gw-join-bl, var(--gw-radius-l))',
    background: 'var(--gw-row-bg)',
  },
  '&::after': {
    content: '""',
    position: 'absolute',
    zIndex: -1,
    bottom: 0,
    height: 1,
    // The line stops where a highlighted row's rounded corner begins.
    left: 'calc(var(--gw-inset-l) + var(--gw-radius-l))',
    right: 'calc(var(--gw-inset-r) + var(--gw-radius-r))',
    background: `var(--gw-row-line, ${gw.line})`,
  },
  // The Assigned calculator opens over the rows below.
  '&:has(.gw-calc-open)': { zIndex: 1 },
});

function edgeStyle({ isStart, isEnd }: Edge): CSSProperties {
  return {
    ['--gw-inset-l' as string]: isStart ? `${INSET}px` : '0px',
    ['--gw-inset-r' as string]: isEnd ? `${INSET}px` : '0px',
    ['--gw-radius-l' as string]: isStart ? `${TILE_RADIUS}px` : '0px',
    ['--gw-radius-r' as string]: isEnd ? `${TILE_RADIUS}px` : '0px',
    ['--gw-corner-l' as string]: isStart ? `${CARD_RADIUS}px` : '0px',
    ['--gw-corner-r' as string]: isEnd ? `${CARD_RADIUS}px` : '0px',
  };
}

/**
 * One cell per month, with the gap between the two cards in two-month
 * view. The first month closes the category card; the second is a card of
 * its own.
 */
function MonthCells({
  months,
  children,
}: {
  months: string[];
  children: (month: string, edge: Edge) => ReactNode;
}) {
  return (
    <>
      {months.map((month, index) => (
        <Fragment key={month}>
          {index > 0 && <div aria-hidden="true" />}
          {children(month, { isStart: index > 0, isEnd: true })}
        </Fragment>
      ))}
    </>
  );
}

/** One month's three columns. */
function MonthBlock({
  isTight,
  edge,
  children,
  style,
  role,
}: {
  /** Two months share the width, so each card packs its numbers closer. */
  isTight: boolean;
  edge: Edge;
  children?: ReactNode;
  style?: CSSProperties;
  role?: 'gridcell';
}) {
  return (
    <div
      role={role}
      className={cellClass}
      style={{
        ...edgeStyle(edge),
        display: 'grid',
        // Two months: Activity gives up some width so Available keeps
        // clear of the card's edge.
        gridTemplateColumns: isTight
          ? 'var(--gw-numbers, minmax(0, 1fr) minmax(0, 0.8fr) minmax(0, 1.1fr))'
          : 'var(--gw-numbers, repeat(3, minmax(0, 1fr)))',
        alignItems: 'center',
        columnGap: isTight ? 6 : 12,
        padding: isTight
          ? `0 ${INSET + 16}px 0 12px`
          : `0 ${INSET + 20}px 0 18px`,
        fontSize: isTight ? 14 : undefined,
        // Numbers line up on their right edge in every column, like a
        // ledger, from the header down.
        justifyItems: 'end',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** The category column's cell in a row. */
function CategoryCell({
  children,
  style,
  role,
  guide,
}: {
  children?: ReactNode;
  style?: CSSProperties;
  role?: 'rowheader' | 'columnheader';
  /** The mark the guides point at. */
  guide?: string;
}) {
  return (
    <div
      role={role}
      data-guide={guide}
      className={cellClass}
      style={{
        ...edgeStyle(CATEGORY_EDGE),
        gap: 12,
        padding: `0 12px 0 ${INSET + 14}px`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function rowStyle(
  columns: string,
  background: string,
  height: number,
): CSSProperties {
  return {
    display: 'grid',
    gridTemplateColumns: columns,
    gridTemplateRows: `${height}px`,
    height,
    fontSize: 14,
    // Cells read their colour from here, so a row can change colour
    // (hover, selected) across all its cards at once.
    ['--gw-row-bg' as string]: background,
  };
}

/** A row that sits on the page, not on a card. */
const ON_PAGE = { ['--gw-card' as string]: 'transparent' };
const NO_LINE = { ['--gw-row-line' as string]: 'transparent' };

const numberStyle: CSSProperties = {
  textAlign: 'right',
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
};

/** What is being dragged, and the gap it would drop into. */
type DragItem = { kind: 'category' | 'group'; id: string };
type DropSpot =
  | { kind: 'category'; groupId: string; beforeId: string | null }
  | { kind: 'group'; beforeId: string | null };

type DragProps = {
  dragging: DragItem | null;
  drop: DropSpot | null;
  onDragStart: (item: DragItem) => void;
  onDragOver: (spot: DropSpot) => void;
  onDrop: () => void;
  onDragEnd: () => void;
};

function isSameSpot(a: DropSpot | null, b: DropSpot) {
  if (!a || a.kind !== b.kind || a.beforeId !== b.beforeId) return false;
  return (
    a.kind === 'group' || (b.kind === 'category' && a.groupId === b.groupId)
  );
}

/** Top or bottom half of the row the pointer is over. */
function isUpperHalf(event: DragEvent<HTMLElement>) {
  const rect = event.currentTarget.getBoundingClientRect();
  return event.clientY < rect.top + rect.height / 2;
}

export function PlanTable({
  months,
  groups,
  collapsed,
  filter,
  onToggleGroup,
  onToggleAllGroups,
  onSetBudget,
  onShowActivity,
  isCompact,
  selected,
  onSelect,
  onPickCategory,
  activeMonth,
  activeMonths = [activeMonth],
  onActivateMonth,
  filterBar,
}: PlanTableProps) {
  const { t } = useTranslation();
  const columns = gridColumns(months.length);
  const visibleIds = groups.flatMap(group =>
    (group.categories ?? [])
      .filter(category => !category.hidden)
      .map(category => category.id),
  );
  const selectedCount = visibleIds.filter(id => selected.includes(id)).length;

  // Shift selects every category between the last one picked and this one,
  // as in YNAB and the account registers.
  const anchorRef = useRef<string | null>(null);
  const rangeTo = (id: string) => {
    const from = anchorRef.current ? visibleIds.indexOf(anchorRef.current) : -1;
    const to = visibleIds.indexOf(id);
    if (from === -1 || to === -1) return [id];
    return visibleIds.slice(Math.min(from, to), Math.max(from, to) + 1);
  };
  const selectCategory = (
    id: string,
    isSelected: boolean,
    isRange: boolean,
  ) => {
    if (isRange && anchorRef.current) {
      onSelect(rangeTo(id), true);
      return;
    }
    anchorRef.current = id;
    onSelect([id], isSelected);
  };
  const pickCategory = (id: string, isAdditive: boolean, isRange: boolean) => {
    if (isRange && anchorRef.current) {
      const range = rangeTo(id);
      onSelect(
        visibleIds.filter(other => !range.includes(other)),
        false,
      );
      onSelect(range, true);
      return;
    }
    anchorRef.current = id;
    onPickCategory(id, isAdditive);
  };
  // Hooks can't run in a loop, so the (at most two) months each get a call.
  const lastMonth = months[months.length - 1];
  const firstUpcoming = useUpcoming(months[0]);
  const lastUpcoming = useUpcoming(lastMonth);
  const plan: MonthPlan = {
    upcoming: new Map([
      [months[0], firstUpcoming],
      [lastMonth, lastUpcoming],
    ]),
  };
  const reorderCategory = useReorderCategoryMutation();
  const reorderGroup = useReorderCategoryGroupMutation();
  const [dragging, setDragging] = useState<DragItem | null>(null);
  const [drop, setDrop] = useState<DropSpot | null>(null);

  const endDrag = () => {
    setDragging(null);
    setDrop(null);
  };

  const onDrop = () => {
    if (dragging && drop) {
      if (dragging.kind === 'group' && drop.kind === 'group') {
        if (drop.beforeId !== dragging.id) {
          reorderGroup.mutate({ id: dragging.id, targetId: drop.beforeId });
        }
      }
      if (dragging.kind === 'category' && drop.kind === 'category') {
        if (drop.beforeId !== dragging.id) {
          reorderCategory.mutate({
            id: dragging.id,
            groupId: drop.groupId,
            targetId: drop.beforeId,
          });
        }
      }
    }
    endDrag();
  };

  const drag: DragProps = {
    dragging,
    drop,
    onDragStart: setDragging,
    onDragOver: spot => {
      if (!isSameSpot(drop, spot)) setDrop(spot);
    },
    onDrop,
    onDragEnd: endDrag,
  };

  const draggedName = (() => {
    if (!dragging) return '';
    if (dragging.kind === 'group') {
      return groups.find(group => group.id === dragging.id)?.name ?? '';
    }
    const category = groups
      .flatMap(group => group.categories ?? [])
      .find(each => each.id === dragging.id);
    return category ? category.name : '';
  })();

  // Like YNAB, the rows move apart to show where the dragged row will land.
  const placeholder = (
    <DropPlaceholder
      columns={columns}
      months={months}
      height={
        dragging?.kind === 'group'
          ? GROUP_ROW_HEIGHT
          : isCompact
            ? COMPACT_ROW_HEIGHT
            : ROW_HEIGHT
      }
      label={draggedName}
      onDrop={onDrop}
    />
  );
  const isGroupGap = (beforeId: string | null) =>
    drop?.kind === 'group' && drop.beforeId === beforeId;
  const isCategoryGap = (groupId: string, beforeId: string | null) =>
    drop?.kind === 'category' &&
    drop.groupId === groupId &&
    drop.beforeId === beforeId;

  const isFiltered = filter !== 'all';
  const isTight = months.length > 1;
  const allCollapsed =
    groups.length > 0 && groups.every(group => collapsed.includes(group.id));

  return (
    <div
      role="grid"
      aria-label={t('Budget')}
      aria-multiselectable
      data-guide="budget-table"
      data-testid="budget-table"
      data-selecting={selectedCount > 0}
      style={{
        flex: '1 1 640px',
        minWidth: 0,
        // Always room for the scroll bar, so nothing shifts when it appears.
        overflowY: 'scroll',
        overflowX: 'auto',
        containerType: 'inline-size',
        paddingBottom: 24,
        color: gw.text,
      }}
      className={css([
        scrollAreaClass,
        {
          // Each group's categories are one card, with the group's name on
          // the page above it. No lines above the first or under the last.
          [`& [role="rowgroup"] > [role="row"]:first-child > *,
            & [role="rowgroup"] > [role="row"]:last-child > *,
            & .gw-heading-row > *`]: {
            '--gw-row-line': 'transparent',
          },
          '& [role="rowgroup"]': { paddingBottom: GROUP_GAP },
          '& [role="rowgroup"] > :first-child + * > *': {
            borderTopLeftRadius: 'var(--gw-corner-l)',
            borderTopRightRadius: 'var(--gw-corner-r)',
          },
          '& [role="rowgroup"] > :last-child:not(:first-child) > *': {
            borderBottomLeftRadius: 'var(--gw-corner-l)',
            borderBottomRightRadius: 'var(--gw-corner-r)',
          },
          // Selected rows next to each other read as one rounded block:
          // no rounded corners where they touch, but the row lines stay.
          [`& [role="row"][aria-selected="true"]:not(:first-child):has(+ [role="row"][aria-selected="true"])`]:
            {
              '--gw-join-bl': '0px',
              '--gw-join-br': '0px',
            },
          [`& [role="row"][aria-selected="true"]:not(:first-child) + [role="row"][aria-selected="true"]`]:
            {
              '--gw-join-tl': '0px',
              '--gw-join-tr': '0px',
            },
          // The boxes that select a whole group stay out of the way until
          // you point at the row, or while something is selected. Without a
          // mouse they always show.
          '@media (hover: hover)': {
            '&:not([data-selecting="true"]) [role="row"]:not(:hover) .gw-pick-all:not(:focus-visible)':
              { opacity: 0 },
          },
        },
        narrowColumns(months.length),
        // While a filter is on, a group with no matching category disappears,
        // and a short note shows when nothing at all matches.
        isFiltered && {
          [`& [role="rowgroup"]:not(:has(> [role="row"] ~ [role="row"]))`]: {
            display: 'none',
          },
          [`&:has([role="rowgroup"] > [role="row"] ~ [role="row"]) .gw-no-matches`]:
            // The row's grid display is inline, so this must win.
            { display: 'none !important' },
        },
      ])}
    >
      {/* The month headings and column headings stay in view while the
          categories scroll. */}
      <div
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 2,
          background: gw.page,
        }}
      >
        {/* Each month's name sits above its numbers, level with the
          filters; with two months, a click on one makes it the month
          Assign, the filters and the side pane work on. */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: columns,
            alignItems: 'end',
            minHeight: TAB_ROW_HEIGHT,
          }}
        >
          <div
            style={{
              // With one month the name adds nothing (it's in the header
              // already), so the filters get the whole line.
              gridColumn: months.length === 1 ? '1 / -1' : undefined,
              display: 'flex',
              alignItems: 'center',
              minWidth: 0,
              paddingBottom: 6,
              paddingRight: 12,
            }}
          >
            {filterBar}
          </div>
          <MonthCells months={months.length === 1 ? [] : months}>
            {month => {
              const isActive = activeMonths.includes(month);
              return (
                <div
                  style={{
                    // The tab's top is level with the filter chips' top.
                    alignSelf: 'end',
                    height: TAB_HEIGHT,
                    display: 'flex',
                    alignItems: 'stretch',
                    paddingBottom: 6,
                  }}
                >
                  <button
                    type="button"
                    aria-pressed={isActive}
                    title={t(
                      'Make {{month}} the month Assign works on. Ctrl-click to pick both months for Quick fill.',
                      { month: monthUtils.format(month, 'MMMM') },
                    )}
                    onClick={event =>
                      onActivateMonth(
                        month,
                        event.ctrlKey || event.metaKey || event.shiftKey,
                      )
                    }
                    className={css({
                      flex: 1,
                      padding: 0,
                      borderRadius: 11,
                      border: 0,
                      font: 'inherit',
                      fontSize: 14,
                      fontWeight: 600,
                      cursor: 'pointer',
                      // The month Assign works on turns gold.
                      background: isActive ? gw.goldSoft : gw.surface,
                      color: isActive ? gw.gold : gw.text,
                      '&:hover': {
                        background: isActive ? gw.goldSoft : gw.tile,
                      },
                    })}
                  >
                    {monthUtils.format(month, 'MMMM yyyy')}
                  </button>
                </div>
              );
            }}
          </MonthCells>
        </div>
        {/* The column headings, with + Category group on the same line. */}
        <div
          role="row"
          className="gw-heading-row"
          style={{
            ...rowStyle(columns, 'transparent', HEADER_ROW_HEIGHT),
            ...ON_PAGE,
            fontSize: 13,
            fontWeight: 500,
            color: gw.muted,
          }}
        >
          <CategoryCell role="columnheader">
            <RingColumn isCompact={isCompact}>
              <CollapseToggle
                isCollapsed={allCollapsed}
                label={
                  allCollapsed
                    ? t('Expand all groups')
                    : t('Collapse all groups')
                }
                onToggle={onToggleAllGroups}
              />
            </RingColumn>
            <span className="gw-roomy-only">
              <Trans>Category</Trans>
            </span>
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
            <span
              data-guide="add-group"
              style={{
                marginLeft: 'auto',
                whiteSpace: 'nowrap',
              }}
            >
              <AddGroupButton />
            </span>
          </CategoryCell>
          <MonthCells months={months}>
            {(month, edge) => (
              <MonthBlock
                isTight={isTight}
                edge={edge}
                style={{ fontSize: 13 }}
              >
                <MonthHeaders />
              </MonthBlock>
            )}
          </MonthCells>
        </div>
      </div>

      {groups.map((group, groupIndex) => {
        // A filter looks through every group, collapsed or not.
        const isCollapsed = !isFiltered && collapsed.includes(group.id);
        const categories = (group.categories ?? []).filter(
          category => !category.hidden,
        );
        return (
          <Fragment key={group.id}>
            {isGroupGap(group.id) && placeholder}
            <div role="rowgroup">
              <GroupRow
                group={group}
                nextGroupId={groups[groupIndex + 1]?.id ?? null}
                firstCategoryId={categories[0]?.id ?? null}
                months={months}
                columns={columns}
                isCollapsed={isCollapsed}
                hasCategories={categories.length > 0}
                onToggle={() => onToggleGroup(group.id)}
                categoryIds={categories.map(category => category.id)}
                selected={selected}
                onSelect={onSelect}
                drag={drag}
                isCompact={isCompact}
              />
              {isCollapsed && isCategoryGap(group.id, categories[0]?.id ?? null)
                ? placeholder
                : null}
              {!isCollapsed &&
                categories.map((category, index) => (
                  <Fragment key={category.id}>
                    {isCategoryGap(group.id, category.id) && placeholder}
                    <SheetNameProvider
                      name={monthUtils.sheetForMonth(activeMonth)}
                    >
                      <CategoryRow
                        category={category}
                        groupId={group.id}
                        nextId={categories[index + 1]?.id ?? null}
                        months={months}
                        activeMonth={activeMonth}
                        columns={columns}
                        filter={filter}
                        onSetBudget={onSetBudget}
                        onShowActivity={onShowActivity}
                        isCompact={isCompact}
                        isSelected={selected.includes(category.id)}
                        onSelect={(isSelected, isRange) =>
                          selectCategory(category.id, isSelected, isRange)
                        }
                        onPick={(isAdditive, isRange) =>
                          pickCategory(category.id, isAdditive, isRange)
                        }
                        drag={drag}
                        plan={plan}
                      />
                    </SheetNameProvider>
                  </Fragment>
                ))}
              {!isCollapsed &&
                categories.length > 0 &&
                isCategoryGap(group.id, null) &&
                placeholder}
            </div>
          </Fragment>
        );
      })}
      {isGroupGap(null) && placeholder}

      {isFiltered && (
        <div
          className="gw-no-matches"
          style={{
            ...rowStyle(columns, 'transparent', ROW_HEIGHT),
            ...ON_PAGE,
            ...NO_LINE,
          }}
        >
          <CategoryCell style={{ color: gw.muted }}>
            <Trans>No categories match this filter in this month.</Trans>
          </CategoryCell>
          <MonthCells months={months}>
            {(month, edge) => <MonthBlock isTight={isTight} edge={edge} />}
          </MonthCells>
        </div>
      )}

      <HiddenCategories />
    </div>
  );
}

/** Scheduled transactions, for each month on screen. */
type MonthPlan = {
  upcoming: Map<string, Map<string, Upcoming[]>>;
};

/** The gap a dragged row would drop into. */
function DropPlaceholder({
  columns,
  months,
  height,
  label,
  onDrop,
}: {
  columns: string;
  months: string[];
  height: number;
  label: string;
  onDrop: () => void;
}) {
  return (
    <div
      aria-hidden="true"
      style={{ ...rowStyle(columns, gw.goldSoft, height), ...NO_LINE }}
      onDragOver={event => event.preventDefault()}
      onDrop={event => {
        event.preventDefault();
        onDrop();
      }}
    >
      <CategoryCell
        style={{
          paddingLeft: INSET + 14 + RING_SIZE + 12,
          color: gw.gold,
          fontWeight: 500,
          opacity: 0.8,
        }}
      >
        {label}
      </CategoryCell>
      <MonthCells months={months}>
        {(month, edge) => (
          <MonthBlock isTight={months.length > 1} edge={edge} />
        )}
      </MonthCells>
    </div>
  );
}

function MonthHeaders() {
  return (
    <>
      <div role="columnheader" style={{ textAlign: 'right' }}>
        <Trans>Assigned</Trans>
      </div>
      <div
        role="columnheader"
        className="gw-roomy-only"
        style={{ textAlign: 'right' }}
      >
        <Trans>Spent</Trans>
      </div>
      <div role="columnheader" style={{ textAlign: 'right' }}>
        <Trans>Available</Trans>
      </div>
    </>
  );
}

type GroupRowProps = {
  group: CategoryGroupEntity;
  nextGroupId: string | null;
  firstCategoryId: string | null;
  months: string[];
  columns: string;
  isCollapsed: boolean;
  hasCategories: boolean;
  onToggle: () => void;
  categoryIds: string[];
  selected: string[];
  onSelect: (categoryIds: string[], isSelected: boolean) => void;
  drag: DragProps;
  isCompact: boolean;
};

function GroupRow({
  group,
  nextGroupId,
  firstCategoryId,
  months,
  columns,
  isCollapsed,
  hasCategories,
  onToggle,
  categoryIds,
  selected,
  onSelect,
  drag,
  isCompact,
}: GroupRowProps) {
  const { t } = useTranslation();
  const selectedCount = categoryIds.filter(id => selected.includes(id)).length;
  const isAllSelected =
    categoryIds.length > 0 && selectedCount === categoryIds.length;
  const isDragged =
    drag.dragging?.kind === 'group' && drag.dragging.id === group.id;
  return (
    <div
      role="row"
      aria-selected={isAllSelected}
      style={{
        ...rowStyle(columns, 'transparent', GROUP_ROW_HEIGHT),
        ...ON_PAGE,
        fontWeight: 600,
        opacity: isDragged ? 0.4 : undefined,
      }}
      className={css({
        '&:hover .gw-add-category, &:hover .gw-grip, &:hover .gw-edit-name': {
          opacity: 1,
        },
      })}
      onDragOver={event => {
        if (!drag.dragging) return;
        event.preventDefault();
        drag.onDragOver(
          drag.dragging.kind === 'group'
            ? {
                kind: 'group',
                beforeId: isUpperHalf(event) ? group.id : nextGroupId,
              }
            : // A category dropped on a group goes to the top of it.
              {
                kind: 'category',
                groupId: group.id,
                beforeId: firstCategoryId,
              },
        );
      }}
      onDrop={event => {
        event.preventDefault();
        drag.onDrop();
      }}
    >
      <CategoryCell role="rowheader">
        <DragHandle
          label={t('Drag {{name}} to reorder', { name: group.name })}
          onStart={() => drag.onDragStart({ kind: 'group', id: group.id })}
          onEnd={drag.onDragEnd}
        />
        <RingColumn isCompact={isCompact}>
          <CollapseToggle
            isCollapsed={isCollapsed || !hasCategories}
            label={
              isCollapsed
                ? t('Expand {{name}}', { name: group.name })
                : t('Collapse {{name}}', { name: group.name })
            }
            onToggle={onToggle}
          />
        </RingColumn>
        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            minWidth: 0,
          }}
        >
          <EditNameMenu kind="group" group={group}>
            {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a bigger mouse target; the chevron does the same from the keyboard */}
            <span
              onClick={onToggle}
              style={{
                fontSize: 15,
                cursor: 'pointer',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {group.name}
            </span>
            <SelectBox
              label={t('Select {{name}}', { name: group.name })}
              isChecked={isAllSelected}
              isIndeterminate={
                selectedCount > 0 && selectedCount < categoryIds.length
              }
              isDisabled={categoryIds.length === 0}
              onChange={isSelected => onSelect(categoryIds, isSelected)}
            />
          </EditNameMenu>
        </span>
        <AddCategoryButton group={group} />
      </CategoryCell>
      <MonthCells months={months}>
        {(month, edge) => (
          <SheetNameProvider name={monthUtils.sheetForMonth(month)}>
            <MonthBlock role="gridcell" isTight={months.length > 1} edge={edge}>
              <GroupMonthCells groupId={group.id} />
            </MonthBlock>
          </SheetNameProvider>
        )}
      </MonthCells>
    </div>
  );
}

/** As wide as a category's ring, so names line up under each other. */
function RingColumn({
  isCompact,
  children,
}: {
  isCompact: boolean;
  children: ReactNode;
}) {
  return (
    <span
      style={{
        width: isCompact ? COMPACT_RING_SIZE : RING_SIZE,
        flexShrink: 0,
        display: 'grid',
        placeItems: 'center',
      }}
    >
      {children}
    </span>
  );
}

/** The chevron that opens or closes a group (or, in the heading, all). */
function CollapseToggle({
  isCollapsed,
  label,
  onToggle,
}: {
  isCollapsed: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!isCollapsed}
      aria-label={label}
      title={label}
      className={css({
        display: 'grid',
        placeItems: 'center',
        flexShrink: 0,
        width: 18,
        height: 22,
        padding: 0,
        border: 0,
        borderRadius: 4,
        background: 'transparent',
        color: gw.muted,
        cursor: 'pointer',
        '&:hover': { color: gw.text },
      })}
    >
      <span
        style={{
          display: 'flex',
          transform: isCollapsed ? 'rotate(-90deg)' : undefined,
          transition: 'transform 120ms',
        }}
      >
        <ChevronDownIcon />
      </span>
    </button>
  );
}

/**
 * What went out, as a plain number. When more came back than went out it
 * says so with a plus.
 */
export function spentText(format: UseFormatResult, activity: number) {
  return activity > 0
    ? `+${format(activity, 'financial')}`
    : format(activity === 0 ? 0 : -activity, 'financial');
}

function GroupMonthCells({ groupId }: { groupId: string }) {
  const format = useFormat();
  const budgeted = useEnvelopeSheetValue(envelopeBudget.groupBudgeted(groupId));
  const spent = useEnvelopeSheetValue(envelopeBudget.groupSumAmount(groupId));
  const balance = useEnvelopeSheetValue(envelopeBudget.groupBalance(groupId));
  return (
    <>
      <Amount style={{ ...numberStyle, color: gw.muted }}>
        {format(budgeted ?? 0, 'financial')}
      </Amount>
      <Amount
        className="gw-roomy-only"
        style={{ ...numberStyle, color: gw.muted }}
      >
        {spentText(format, spent ?? 0)}
      </Amount>
      <Amount
        style={{
          ...numberStyle,
          color: (balance ?? 0) < 0 ? gw.red : gw.muted,
        }}
      >
        {format(balance ?? 0, 'financial')}
      </Amount>
    </>
  );
}

type CategoryRowProps = {
  isCompact: boolean;
  category: CategoryEntity;
  groupId: string;
  /** The next category in the group, for working out drop gaps. */
  nextId: string | null;
  months: string[];
  /** Bars, hints and filters follow this month, like Assign does. */
  activeMonth: string;
  drag: DragProps;
  columns: string;
  filter: PlanFilter;
  onSetBudget: (month: string, categoryId: string, amount: number) => void;
  onShowActivity: (categoryId: string, month: string) => void;
  isSelected: boolean;
  onSelect: (isSelected: boolean, isRange: boolean) => void;
  onPick: (isAdditive: boolean, isRange: boolean) => void;
  plan: MonthPlan;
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
  const target = useTarget(categoryId, month);
  const budgeted =
    useEnvelopeSheetValue(envelopeBudget.catBudgeted(categoryId)) ?? 0;
  const spent =
    useEnvelopeSheetValue(envelopeBudget.catSumAmount(categoryId)) ?? 0;
  const balance =
    useEnvelopeSheetValue(envelopeBudget.catBalance(categoryId)) ?? 0;
  const isSnoozed = snoozed.ids.includes(categoryId);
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

function CategoryRow({
  category,
  groupId,
  nextId,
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
  plan,
}: CategoryRowProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const upcoming = plan.upcoming.get(activeMonth)?.get(category.id) ?? [];
  const numbers = {
    ...useCategoryNumbers(category.id, activeMonth),
    bills: sumAmounts(upcoming),
  };
  const snooze = useSnoozed(activeMonth);
  const { status, progress, snoozed, isSpent } = describeCategory(numbers);

  if (!matchesFilter(filter, status, numbers)) {
    return null;
  }

  const { emoji, label } = splitEmoji(category.name);
  const isDragged =
    drag.dragging?.kind === 'category' && drag.dragging.id === category.id;

  const { text: hint, tone } = categoryHint(
    t,
    format,
    numbers,
    upcoming,
    activeMonth,
  );
  const hintColour = hintColours[tone];

  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a mouse shortcut; the row's checkbox does the same from the keyboard
    <div
      role="row"
      aria-selected={isSelected}
      onClick={event => {
        if (isRowBackgroundClick(event)) {
          onPick(event.metaKey || event.ctrlKey, event.shiftKey);
        }
      }}
      onDragOver={event => {
        if (drag.dragging?.kind !== 'category') return;
        event.preventDefault();
        drag.onDragOver({
          kind: 'category',
          groupId,
          beforeId: isUpperHalf(event) ? category.id : nextId,
        });
      }}
      onDrop={event => {
        event.preventDefault();
        drag.onDrop();
      }}
      data-category={category.id}
      style={{
        ...rowStyle(
          columns,
          isSelected ? gw.rowSelected : 'transparent',
          isCompact ? COMPACT_ROW_HEIGHT : ROW_HEIGHT,
        ),
        opacity: isDragged ? 0.4 : undefined,
      }}
      className={css({
        cursor: 'pointer',
        // The row's colour is an inline variable, so hover must override it.
        '&:hover': {
          '--gw-row-bg': `${isSelected ? gw.rowSelected : gw.rowHover} !important`,
        },
        '&:hover .gw-snooze, & .gw-snooze:focus-visible, &:hover .gw-grip, &:hover .gw-edit-name':
          { opacity: 1 },
        // Like YNAB, the Assigned amount shows as a field you can type in
        // when you point at or pick the row.
        '&:hover .gw-assigned, &[aria-selected="true"] .gw-assigned': {
          borderColor: gw.line,
          background: gw.surfaceRaised,
        },
      })}
    >
      <CategoryCell role="rowheader" guide="category-row">
        <DragHandle
          label={t('Drag {{name}} to reorder', { name: label })}
          onStart={() =>
            drag.onDragStart({ kind: 'category', id: category.id })
          }
          onEnd={drag.onDragEnd}
        />
        <PickRing
          label={t('Select {{name}}', { name: label })}
          isChecked={isSelected}
          onChange={onSelect}
          size={isCompact ? COMPACT_RING_SIZE : RING_SIZE}
        >
          <span
            role="progressbar"
            aria-label={t('{{name}} progress', { name: label })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            style={{ display: 'block' }}
          >
            <CategoryRing
              emoji={emoji}
              label={label}
              status={isSpent ? 'funded' : status}
              progress={progress}
              size={isCompact ? COMPACT_RING_SIZE : RING_SIZE}
            />
          </span>
        </PickRing>
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: 1,
            minWidth: 0,
          }}
        >
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontWeight: 500,
              minWidth: 0,
              height: 20,
            }}
          >
            <EditNameMenu kind="category" category={category}>
              <span
                style={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontSize: 15,
                  fontWeight: 500,
                }}
              >
                {label}
              </span>
              {numbers.target != null && (
                <button
                  type="button"
                  aria-pressed={snoozed}
                  aria-label={
                    snoozed
                      ? t('Resume the target for {{name}}', { name: label })
                      : t('Pause the target for {{name}} this month', {
                          name: label,
                        })
                  }
                  title={snoozed ? t('Resume target') : t('Pause this month')}
                  onClick={() => snooze.toggle(category.id)}
                  className={`gw-snooze ${css({
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                    // Small enough to never make the row taller.
                    width: 20,
                    height: 20,
                    padding: 0,
                    borderRadius: 6,
                    border: 0,
                    background: snoozed ? gw.tile : 'transparent',
                    color: snoozed ? gw.lilac : gw.muted,
                    cursor: 'pointer',
                    opacity: snoozed ? 1 : 0,
                    '&:hover': { background: gw.tile, color: gw.lilac },
                  })}`}
                >
                  <SnoozeIcon size={12} />
                </button>
              )}
            </EditNameMenu>
            {!isCompact && months.length === 1 && (
              <AccountChips categoryId={category.id} />
            )}
            {/* Just the mark: the row's name needs the room */}
            <LoanLinkChip categoryId={category.id} isShort />
          </span>
          {hint && !isCompact && (
            <PrivacyFilter>
              <span
                style={{
                  display: 'block',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontSize: 12.5,
                  lineHeight: '16px',
                  color: hintColour,
                }}
              >
                {hint}
              </span>
            </PrivacyFilter>
          )}
        </div>
      </CategoryCell>
      <MonthCells months={months}>
        {(month, edge) => (
          <SheetNameProvider name={monthUtils.sheetForMonth(month)}>
            <MonthBlock role="gridcell" isTight={months.length > 1} edge={edge}>
              <CategoryMonthCells
                category={category}
                month={month}
                plan={plan}
                onSetBudget={onSetBudget}
                onShowActivity={onShowActivity}
              />
            </MonthBlock>
          </SheetNameProvider>
        )}
      </MonthCells>
    </div>
  );
}

export function sumAmounts(items: Upcoming[]) {
  return items.reduce((sum, item) => sum + item.amount, 0);
}

const pillColours: Record<CategoryStatus, [string, string]> = {
  funded: [gw.greenSoft, gw.green],
  underfunded: [gw.goldTint, gw.gold],
  overspent: [gw.redTint, gw.red],
  empty: ['transparent', gw.muted],
};

/**
 * The Available pill's look, shared by the Plan and the side pane so they
 * always match. Like YNAB, money that won't cover this month's scheduled
 * bills turns the pill gold with a calendar.
 */
export function availablePill({
  status,
  balance,
  hasTarget,
  snoozed,
  upcomingTotal,
}: {
  status: CategoryStatus;
  balance: number;
  hasTarget: boolean;
  snoozed: boolean;
  /** Scheduled amounts still to come this month (spending is negative). */
  upcomingTotal: number;
}): { colours: [string, string]; icon: ReactNode } {
  if (status === 'overspent') {
    return {
      colours: pillColours.overspent,
      icon: <AlertIcon cutout={gw.surface} />,
    };
  }
  if (upcomingTotal < 0 && balance + upcomingTotal < 0) {
    return { colours: pillColours.underfunded, icon: <CalendarIcon /> };
  }
  if (snoozed) {
    return { colours: pillColours[status], icon: <SnoozeIcon /> };
  }
  if (status === 'funded' && hasTarget && balance === 0) {
    // Done and nothing left: quiet, so green always means money to spend
    return { colours: pillColours.empty, icon: null };
  }
  return { colours: pillColours[status], icon: null };
}

type CategoryMonthCellsProps = {
  category: CategoryEntity;
  month: string;
  plan: MonthPlan;
  onSetBudget: (month: string, categoryId: string, amount: number) => void;
  onShowActivity: (categoryId: string, month: string) => void;
};

function CategoryMonthCells({
  category,
  month,
  plan,
  onSetBudget,
  onShowActivity,
}: CategoryMonthCellsProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const upcoming = plan.upcoming.get(month)?.get(category.id) ?? [];
  const numbers = {
    ...useCategoryNumbers(category.id, month),
    bills: sumAmounts(upcoming),
  };
  const { status, snoozed } = describeCategory(numbers);
  const pill = availablePill({
    status,
    balance: numbers.balance,
    hasTarget: numbers.target != null,
    snoozed,
    upcomingTotal: sumAmounts(upcoming),
  });
  const [background, foreground] = pill.colours;
  const activityRef = useRef<HTMLButtonElement>(null);
  const [isActivityOpen, setIsActivityOpen] = useState(false);
  const moveRef = useRef<HTMLButtonElement>(null);
  const [isMoveOpen, setIsMoveOpen] = useState(false);

  return (
    <>
      <AssignedInput
        month={month}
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
        aria-label={t('Spent in {{name}}: {{amount}}', {
          name: category.name,
          amount: spentText(format, numbers.spent),
        })}
        onClick={() => setIsActivityOpen(true)}
        className={`gw-roomy-only ${css({
          ...numberStyle,
          border: 0,
          background: 'transparent',
          color: numbers.spent > 0 ? gw.green : gw.muted,
          font: 'inherit',
          cursor: 'pointer',
          padding: '4px 0',
          '&:hover': { color: gw.text, textDecoration: 'underline' },
        })}`}
      >
        <PrivacyFilter style={rightAlignedPrivacy}>
          {spentText(format, numbers.spent)}
        </PrivacyFilter>
      </button>
      <div style={{ ...numberStyle }}>
        <button
          ref={moveRef}
          type="button"
          data-guide="available"
          data-overspent={numbers.balance < 0}
          aria-haspopup="dialog"
          aria-expanded={isMoveOpen}
          aria-label={t('Move money for {{name}}, {{amount}} available', {
            name: category.name,
            amount: format(numbers.balance, 'financial'),
          })}
          onClick={() => setIsMoveOpen(true)}
          className={css({
            border: 0,
            font: 'inherit',
            cursor: 'pointer',
            '&:hover': { filter: 'brightness(1.12)' },
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            height: 28,
            boxSizing: 'border-box',
            padding: '0 10px',
            // The amount itself lines up with the totals and the heading.
            marginRight: -10,
            borderRadius: 10,
            background,
            color: foreground,
            fontWeight: 600,
            fontSize: 15,
          })}
        >
          {pill.icon}
          <PrivacyFilter style={rightAlignedPrivacy}>
            {format(numbers.balance, 'financial')}
          </PrivacyFilter>
        </button>
        <GwPopover
          triggerRef={moveRef}
          isOpen={isMoveOpen}
          onOpenChange={setIsMoveOpen}
          placement="bottom end"
          width={300}
        >
          <MoveMoney
            month={month}
            categoryId={category.id}
            balance={numbers.balance}
            onDone={() => setIsMoveOpen(false)}
          />
        </GwPopover>
      </div>
    </>
  );
}

type AssignedInputProps = {
  month: string;
  value: number;
  label: string;
  onSave: (amount: number) => void;
};

/** Field and button share one size, so the row never moves while typing. */
const assignedBox: CSSProperties = {
  ...numberStyle,
  // The box reaches past the column by its padding, so the amount itself
  // lines up with the group totals and the heading above it.
  width: 'calc(100% + 9px)',
  marginRight: -9,
  height: 28,
  boxSizing: 'border-box',
  borderRadius: 8,
  font: 'inherit',
};

const CALCULATOR_KEYS: Array<[string, string]> = [
  ['+', '+'],
  ['-', '−'],
  ['*', '×'],
  ['/', '÷'],
];

/** The Assigned amount above or below this one, in the same month. */
function neighbouringAmount(input: HTMLElement, month: string, step: 1 | -1) {
  const cells = [
    ...document.querySelectorAll<HTMLElement>(
      `[data-assigned-month="${month}"]`,
    ),
  ];
  return cells[cells.indexOf(input) + step] ?? null;
}

function AssignedInput({ month, value, label, onSave }: AssignedInputProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const [draft, setDraft] = useState<string | null>(null);
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const commit = () => {
    if (draft == null) return;
    // Sums like "20+5" work out, as in YNAB.
    const parsed = format.fromEdit(draft, value);
    setDraft(null);
    setIsCalculatorOpen(false);
    if (parsed != null && parsed !== value) {
      onSave(parsed);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === 'Tab') {
      // On to the next category, so a whole month can be typed in one go
      const next = neighbouringAmount(
        event.currentTarget,
        month,
        event.shiftKey ? -1 : 1,
      );
      if (event.key === 'Enter' || next) {
        event.preventDefault();
      }
      commit();
      next?.click();
    } else if (event.key === 'Escape') {
      setDraft(null);
      setIsCalculatorOpen(false);
    }
  };

  const addOperator = (operator: string) => {
    const input = inputRef.current;
    setDraft(current => {
      const text = current ?? '';
      // With the amount selected (as it is on opening), keep it and add on.
      if (input && input.selectionStart !== input.selectionEnd) {
        return `${text}${operator}`;
      }
      const at = input?.selectionStart ?? text.length;
      return `${text.slice(0, at)}${operator}${text.slice(at)}`;
    });
    input?.focus();
  };

  if (draft != null) {
    return (
      <div
        className={isCalculatorOpen ? 'gw-calc-open' : undefined}
        style={{
          position: 'relative',
          width: 'calc(100% + 9px)',
          marginRight: -9,
        }}
      >
        <input
          ref={inputRef}
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- opened by the user's click
          autoFocus
          data-assigned-month={month}
          aria-label={t('Assigned to {{name}}', { name: label })}
          value={draft}
          onChange={event => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={onKeyDown}
          onFocus={event => event.target.select()}
          className={css({
            ...assignedBox,
            width: '100%',
            marginRight: 0,
            padding: '0 8px 0 26px',
            border: `1px solid ${gw.gold}`,
            boxShadow: `0 0 0 1px ${gw.gold}`,
            background: gw.surfaceRaised,
            color: gw.text,
            outline: 'none',
          })}
        />
        {/* Like YNAB's: a small calculator inside the field. The buttons
          don't take focus, so the field stays open while you use them. */}
        <button
          type="button"
          aria-label={t('Calculator')}
          aria-expanded={isCalculatorOpen}
          title={t('Calculator')}
          onMouseDown={event => event.preventDefault()}
          onClick={() => setIsCalculatorOpen(!isCalculatorOpen)}
          className={css({
            position: 'absolute',
            left: 5,
            top: 5,
            display: 'grid',
            placeItems: 'center',
            width: 18,
            height: 18,
            padding: 0,
            border: 0,
            borderRadius: 4,
            background: isCalculatorOpen ? gw.tile : 'transparent',
            color: isCalculatorOpen ? gw.gold : gw.muted,
            cursor: 'pointer',
            '&:hover': { color: gw.gold },
          })}
        >
          <CalculatorIcon />
        </button>
        {isCalculatorOpen && (
          <div
            role="group"
            aria-label={t('Calculator')}
            style={{
              position: 'absolute',
              top: 'calc(100% + 8px)',
              left: 0,
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 30px)',
              gap: 6,
              padding: 8,
              borderRadius: 10,
              background: gw.surfaceRaised,
              border: `1px solid ${gw.line}`,
              boxShadow: gw.shadow,
            }}
          >
            {CALCULATOR_KEYS.map(([operator, symbol]) => (
              <button
                key={operator}
                type="button"
                aria-label={operator}
                onMouseDown={event => event.preventDefault()}
                onClick={() => addOperator(operator)}
                className={css({
                  height: 30,
                  padding: 0,
                  border: 0,
                  borderRadius: 7,
                  background: gw.tile,
                  color: gw.lilac,
                  font: 'inherit',
                  fontSize: 16,
                  fontWeight: 600,
                  cursor: 'pointer',
                  '&:hover': { background: gw.tileHover, color: gw.text },
                })}
              >
                {symbol}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      data-guide="assigned-cell"
      data-assigned-month={month}
      aria-label={t('Edit assigned for {{name}}', { name: label })}
      onClick={() => setDraft(format.forEdit(value))}
      className={`gw-assigned ${css({
        ...assignedBox,
        border: '1px solid transparent',
        padding: '0 8px',
        background: 'transparent',
        color: value === 0 ? gw.muted : gw.text,
        cursor: 'text',
        '&:hover': { borderColor: gw.gold, background: gw.surfaceRaised },
      })}`}
    >
      <PrivacyFilter style={rightAlignedPrivacy}>
        {format(value, 'financial')}
      </PrivacyFilter>
    </button>
  );
}

/** Plus, minus, times and divide in a little square. */
function CalculatorIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M2 4h4M4 2v4M10 4h4M2.6 10.6l2.8 2.8M5.4 10.6l-2.8 2.8M10 11h4M12 9.4v.01M12 12.6v.01" />
    </svg>
  );
}

/** A calendar: bills scheduled later this month need more than is here. */
export function CalendarIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}

function Amount({
  children,
  className,
  style,
}: {
  children: string;
  className?: string;
  style: CSSProperties;
}) {
  return (
    <div className={className} style={style}>
      <PrivacyFilter style={rightAlignedPrivacy}>{children}</PrivacyFilter>
    </div>
  );
}

type PlanToolbarProps = {
  activeMonth: string;
  isCompact: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onToggleCompact: () => void;
};

/**
 * Undo, Redo, Money moves and the compact toggle. They sit in the strip
 * above the side pane, level with the filters, so the table starts straight
 * with its column headings.
 */
export function PlanToolbar({
  activeMonth,
  isCompact,
  onUndo,
  onRedo,
  onToggleCompact,
}: PlanToolbarProps) {
  const { t } = useTranslation();
  return (
    <div
      role="toolbar"
      aria-label={t('Budget actions')}
      style={{ display: 'flex', gap: 6, alignItems: 'center' }}
    >
      <UndoRedoButtons onUndo={onUndo} onRedo={onRedo} />
      <RecentMoves month={activeMonth} />
      <IconTile
        onClick={onToggleCompact}
        label={isCompact ? t('Expanded view') : t('Compact view')}
      >
        <span aria-hidden="true" style={{ display: 'flex' }}>
          {isCompact ? <ExpandIcon /> : <CompactIcon />}
        </span>
      </IconTile>
    </div>
  );
}

/**
 * Undo and Redo. The history is shared by the whole app, so a change made on
 * the Budget can be undone from an account and the other way round.
 */
export function UndoRedoButtons({
  onUndo,
  onRedo,
}: {
  onUndo: () => void;
  onRedo: () => void;
}) {
  const { t } = useTranslation();
  const { canUndo, canRedo } = useUndoAvailability();
  return (
    <>
      <IconTile
        label={t('Undo')}
        guide="undo"
        disabled={!canUndo}
        onClick={onUndo}
      >
        <UndoIcon />
      </IconTile>
      <IconTile label={t('Redo')} disabled={!canRedo} onClick={onRedo}>
        <span style={{ display: 'flex', transform: 'scaleX(-1)' }}>
          <UndoIcon />
        </span>
      </IconTile>
    </>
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
function SnoozeIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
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

/** Six dots: grab here to drag a row somewhere else. */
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
        // In the card's margin, so it takes no room from the row.
        position: 'absolute',
        left: INSET,
        display: 'grid',
        placeItems: 'center',
        width: 14,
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
  /** isRange: Shift was held, so everything since the last pick goes too. */
  onChange: (isChecked: boolean, isRange: boolean) => void;
};

function SelectBox({
  label,
  isChecked,
  isIndeterminate = false,
  isDisabled = false,
  onChange,
}: SelectBoxProps) {
  const ref = useRef<HTMLInputElement>(null);
  const isShiftRef = useRef(false);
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
      onPointerDown={event => {
        isShiftRef.current = event.shiftKey;
      }}
      onKeyDown={() => {
        isShiftRef.current = false;
      }}
      onChange={event => onChange(event.target.checked, isShiftRef.current)}
      className={`gw-pick-all ${css({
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
      })}`}
    />
  );
}

/**
 * A category's ring is also its tick box: point at it and it offers a tick,
 * click it and the category joins the selection.
 */
function PickRing({
  label,
  isChecked,
  onChange,
  size,
  children,
}: {
  label: string;
  isChecked: boolean;
  /** isRange: Shift was held, so everything since the last pick goes too. */
  onChange: (isChecked: boolean, isRange: boolean) => void;
  size: number;
  children: ReactNode;
}) {
  const isShiftRef = useRef(false);
  return (
    <label
      className={css({
        position: 'relative',
        flexShrink: 0,
        width: size,
        height: size,
        cursor: 'pointer',
        '& > .gw-tick': {
          position: 'absolute',
          inset: 0,
          display: 'grid',
          placeItems: 'center',
          borderRadius: 999,
          opacity: 0,
          background: gw.tileHover,
          color: gw.muted,
        },
        '&:hover > .gw-tick': { opacity: 1 },
        '& > input:checked ~ .gw-tick': {
          opacity: 1,
          background: gw.gold,
          color: gw.onGold,
        },
        '&:has(> input:focus-visible)': {
          outline: `2px solid ${gw.lilac}`,
          outlineOffset: 2,
          borderRadius: 999,
        },
      })}
      onPointerDown={event => {
        isShiftRef.current = event.shiftKey;
      }}
    >
      <input
        type="checkbox"
        aria-label={label}
        checked={isChecked}
        onKeyDown={() => {
          isShiftRef.current = false;
        }}
        onChange={event => onChange(event.target.checked, isShiftRef.current)}
        style={{
          position: 'absolute',
          inset: 0,
          margin: 0,
          opacity: 0,
          cursor: 'pointer',
        }}
      />
      {children}
      <span aria-hidden="true" className="gw-tick">
        <PhoneIcon name="check" size={size * 0.5} weight={2.8} />
      </span>
    </label>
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
