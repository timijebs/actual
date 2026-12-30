import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';

import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { SidebarMenuButton, TitlebarActions } from '#components/Titlebar';
import { useFormat } from '#hooks/useFormat';
import { useNotes } from '#hooks/useNotes';
import { useResizeObserver } from '#hooks/useResizeObserver';
import { SheetNameProvider } from '#hooks/useSheetName';
import { envelopeBudget } from '#spreadsheet/bindings';

import { AutoAssignList, useAutoAssignPreview } from './AutoAssign';
import {
  ExpectedMoneyCard,
  ForecastSwitch,
  ForecastTag,
} from './forecast/ForecastControls';
import { useForecast } from './forecast/forecastStore';
import { GwPopover } from './GwPopover';
import { ManualAssign } from './ManualAssign';
import { NoteEditor } from './NoteEditor';
import { CheckIcon, ChevronDownIcon } from './PlanTable';
import { BoltIcon } from './SideCards';
import { gw } from './tokens';

type PlanHeaderProps = {
  month: string;
  /** The month the Ready to Assign box and its Assign menu work on. */
  activeMonth: string;
  monthCount: number;
  /** The category picked on the Plan, offered first when assigning by hand. */
  selectedCategoryId?: string;
  canGoBack: boolean;
  canGoForward: boolean;
  /** The first and last months the budget has. */
  bounds: { start: string; end: string };
  onChangeMonth: (month: string) => void;
  onChangeMonthCount: (count: number) => void;
};

export function PlanHeader({
  month,
  activeMonth,
  monthCount,
  selectedCategoryId,
  canGoBack,
  canGoForward,
  bounds,
  onChangeMonth,
  onChangeMonthCount,
}: PlanHeaderProps) {
  const { t } = useTranslation();
  const { status } = useForecast();
  const isForecast = status.active;
  // What fits beside Unassigned picks one of three layouts, so nothing is cut
  // off or covered on a smaller window:
  // wide: one row, Unassigned in the middle;
  // tight: in a forecast, Expected money gets its own row under the tools;
  // narrow: month and tools on top, Unassigned, Expected money and the 1 or 2
  // months buttons below.
  const [width, setWidth] = useState(Number.POSITIVE_INFINITY);
  const headerRef = useResizeObserver<HTMLElement>(
    rect => setWidth(rect.width),
    { measureOnAttach: true },
  );
  // What sits at the right differs: "3 uncategorized transactions", the sync
  // button and the user's name come and go. So it is measured.
  const [readyWidth, setReadyWidth] = useState(0);
  const readyRef = useResizeObserver<HTMLDivElement>(
    rect => setReadyWidth(rect.width),
    { measureOnAttach: true },
  );
  const [actionsWidth, setActionsWidth] = useState(0);
  const actionsRef = useResizeObserver<HTMLDivElement>(
    rect => setActionsWidth(rect.width),
    { measureOnAttach: true },
  );
  const sideRoom = (width - readyWidth) / 2 - COLUMN_GAP;
  const toolsWidth = MONTHS_WIDTH + TOOLS_GAP + actionsWidth;
  const monthWidth =
    MONTH_WIDTH + (month === monthUtils.currentMonth() ? 0 : TODAY_WIDTH);
  const layout =
    width < monthWidth + readyWidth + toolsWidth + 2 * COLUMN_GAP
      ? 'narrow'
      : sideRoom < EXPECTED_WIDTH + TOOLS_GAP + toolsWidth
        ? 'tight'
        : 'wide';
  // Unassigned moves off the exact middle before anything has to wrap
  const isCentred = sideRoom >= Math.max(monthWidth, toolsWidth);
  const hasExpectedRow = isForecast && layout !== 'wide';

  const monthsShown = (
    <div
      role="group"
      aria-label={t('Months shown')}
      style={{
        display: 'flex',
        flexShrink: 0,
        padding: 3,
        borderRadius: 10,
        background: gw.surface,
        border: `1px solid ${gw.line}`,
      }}
    >
      {[1, 2].map(count => (
        <button
          key={count}
          type="button"
          aria-pressed={monthCount === count}
          aria-label={t('Show {{count}} months', { count })}
          onClick={() => onChangeMonthCount(count)}
          className={css({
            minWidth: 36,
            minHeight: 36,
            borderRadius: 8,
            border: 0,
            background: monthCount === count ? gw.surfaceRaised : 'transparent',
            color: monthCount === count ? gw.text : gw.muted,
            font: 'inherit',
            fontSize: 13,
            fontWeight: 700,
            cursor: 'pointer',
          })}
        >
          {count}
        </button>
      ))}
    </div>
  );

  return (
    <header
      ref={headerRef}
      style={{
        display: 'grid',
        gridTemplateColumns:
          layout === 'narrow'
            ? 'auto minmax(0, 1fr)'
            : isCentred
              ? 'minmax(0, 1fr) auto minmax(0, 1fr)'
              : 'auto minmax(0, 1fr) auto',
        gridTemplateAreas:
          layout === 'narrow'
            ? '"left tools" "ready expected"'
            : hasExpectedRow
              ? '"left ready tools" "expected expected expected"'
              : '"left ready tools"',
        alignItems: 'center',
        columnGap: COLUMN_GAP,
        rowGap: layout === 'narrow' || hasExpectedRow ? 10 : 0,
      }}
    >
      <div
        style={{
          gridArea: 'left',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          minWidth: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <SidebarMenuButton />
          <RoundButton
            label={t('Previous month')}
            isDisabled={!canGoBack}
            onPress={() => onChangeMonth(monthUtils.subMonths(month, 1))}
          >
            <ArrowIcon direction="left" />
          </RoundButton>
          <div style={{ padding: '0 6px' }}>
            <MonthPicker
              month={month}
              monthCount={monthCount}
              bounds={bounds}
              onChangeMonth={onChangeMonth}
            />
            <MonthNote month={activeMonth} showMonth={monthCount > 1} />
          </div>
          <RoundButton
            label={t('Next month')}
            isDisabled={!canGoForward}
            onPress={() => onChangeMonth(monthUtils.addMonths(month, 1))}
          >
            <ArrowIcon direction="right" />
          </RoundButton>
          {month !== monthUtils.currentMonth() && (
            <button
              type="button"
              onClick={() => onChangeMonth(monthUtils.currentMonth())}
              className={css({
                marginLeft: 6,
                minHeight: 32,
                padding: '0 10px',
                borderRadius: 8,
                border: `1px solid ${gw.line}`,
                background: 'transparent',
                color: gw.lilac,
                font: 'inherit',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              })}
            >
              <Trans>Today</Trans>
            </button>
          )}
        </div>
        <ForecastSwitch
          shownMonth={monthUtils.addMonths(month, monthCount - 1)}
        />
      </div>

      {/* Like YNAB, Ready to Assign is one number for the whole budget: what
          is left after every month's assignments, past and future. That is
          the leftover of the budget's last month, without overspending from
          this month on: like YNAB, it only comes out of Unassigned once the
          month is over (or when covered by hand). */}
      <div
        ref={readyRef}
        style={{
          gridArea: 'ready',
          justifySelf: layout === 'narrow' ? 'start' : 'center',
        }}
      >
        <SheetNameProvider name={monthUtils.sheetForMonth(bounds.end)}>
          <BudgetLeftover months={overspendingMonths(bounds.end)}>
            {toBudget => (
              <SheetNameProvider name={monthUtils.sheetForMonth(activeMonth)}>
                <ReadyToAssign
                  month={activeMonth}
                  toBudget={toBudget}
                  selectedCategoryId={selectedCategoryId}
                />
              </SheetNameProvider>
            )}
          </BudgetLeftover>
        </SheetNameProvider>
      </div>

      <div
        style={{
          gridArea: 'tools',
          display: 'flex',
          justifyContent: 'flex-end',
          alignItems: 'center',
          gap: TOOLS_GAP,
          minWidth: 0,
        }}
      >
        {layout === 'wide' && <ExpectedMoneyCard month={activeMonth} />}
        {layout !== 'narrow' && monthsShown}
        <div ref={actionsRef} style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
          <TitlebarActions />
        </div>
      </div>
      {(hasExpectedRow || layout === 'narrow') && (
        <div
          style={{
            gridArea: 'expected',
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: TOOLS_GAP,
            minWidth: 0,
          }}
        >
          {isForecast && (
            <div
              style={{
                display: 'flex',
                flex: 1,
                justifyContent: 'flex-end',
                minWidth: 0,
                // lets the Expected money card adapt to the room it has
                containerType: 'inline-size',
              }}
            >
              <ExpectedMoneyCard month={activeMonth} />
            </div>
          )}
          {layout === 'narrow' && monthsShown}
        </div>
      )}
    </header>
  );
}

/** The month with its arrows and the Forecast switch. */
const MONTH_WIDTH = 345;
const TODAY_WIDTH = 70;
const COLUMN_GAP = 16;
const TOOLS_GAP = 10;
/** The 1 or 2 months buttons. */
const MONTHS_WIDTH = 80;
/** Expected money with its ideas button and a total of five figures. */
const EXPECTED_WIDTH = 330;

/**
 * The months whose "overspent last month" the last month's leftover already
 * takes off: from the month after this one to the budget's last month.
 */
function overspendingMonths(end: string) {
  const first = monthUtils.addMonths(monthUtils.currentMonth(), 1);
  return first <= end ? monthUtils.rangeInclusive(first, end) : [];
}

function BudgetLeftover({
  months,
  children,
}: {
  months: string[];
  children: (toBudget: number) => ReactNode;
}) {
  const toBudget = useEnvelopeSheetValue(envelopeBudget.toBudget) ?? 0;
  return (
    <AddBackOverspending months={months}>
      {overspent => children(toBudget - overspent)}
    </AddBackOverspending>
  );
}

/** Adds up "overspent last month" (zero or less) over `months`. */
function AddBackOverspending({
  months,
  children,
}: {
  months: string[];
  children: (overspent: number) => ReactNode;
}) {
  if (months.length === 0) {
    return children(0);
  }
  const [first, ...rest] = months;
  return (
    <SheetNameProvider name={monthUtils.sheetForMonth(first)}>
      <LastMonthOverspent>
        {overspent => (
          <AddBackOverspending months={rest}>
            {more => children(overspent + more)}
          </AddBackOverspending>
        )}
      </LastMonthOverspent>
    </SheetNameProvider>
  );
}

function LastMonthOverspent({
  children,
}: {
  children: (overspent: number) => ReactNode;
}) {
  const overspent =
    useEnvelopeSheetValue(envelopeBudget.lastMonthOverspent) ?? 0;
  return children(overspent);
}

function ReadyToAssign({
  month,
  toBudget,
  selectedCategoryId,
}: {
  month: string;
  /** Ready to Assign for the whole budget, in integer cents. */
  toBudget: number;
  selectedCategoryId?: string;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const preview = useAutoAssignPreview(month, []);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [tab, setTab] = useState<'auto' | 'manual'>('auto');

  const isOver = toBudget < 0;
  const isZero = toBudget === 0;
  // At zero the box goes quiet and grey, like YNAB: nothing left to do.
  const background = isOver ? gw.overBg : isZero ? gw.tile : gw.readyBg;
  const textColour = isZero ? gw.muted : gw.white;
  const buttonBackground = isOver ? gw.overButton : gw.readyButton;

  const label = isOver
    ? t('Assigned too much')
    : isZero
      ? t('Everything is assigned')
      : t('Unassigned');

  return (
    <div
      data-guide="unassigned"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 28,
        minWidth: 260,
        boxSizing: 'border-box',
        justifyContent: 'space-between',
        padding: isZero ? '12px 20px 12px 24px' : '12px 12px 12px 24px',
        borderRadius: 16,
        background,
        color: textColour,
        position: 'relative',
      }}
    >
      <ForecastTag />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span
          style={{
            fontSize: 24,
            fontWeight: 700,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <PrivacyFilter>{format(toBudget, 'financial')}</PrivacyFilter>
        </span>
        <span style={{ fontSize: 13, fontWeight: 600 }}>{label}</span>
      </div>
      {isZero ? (
        <span
          style={{
            width: 32,
            height: 32,
            borderRadius: 999,
            background: gw.muted,
            color: gw.tile,
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <CheckIcon />
        </span>
      ) : (
        <>
          <button
            ref={triggerRef}
            type="button"
            data-guide="assign-button"
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            onClick={() => {
              // Fixing an overspend is usually one category: start there.
              setTab(isOver ? 'manual' : 'auto');
              setIsOpen(true);
            }}
            className={css({
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              minHeight: 44,
              padding: '0 18px',
              borderRadius: 10,
              border: 0,
              background: buttonBackground,
              color: gw.white,
              font: 'inherit',
              fontSize: 15,
              fontWeight: 700,
              cursor: 'pointer',
            })}
          >
            {isOver ? <Trans>Fix</Trans> : <Trans>Assign</Trans>}
            <ChevronDownIcon />
          </button>
          <GwPopover
            triggerRef={triggerRef}
            isOpen={isOpen}
            onOpenChange={setIsOpen}
            placement="bottom"
            width={320}
            style={{ padding: 14 }}
          >
            <div
              role="tablist"
              data-guide="assign-ways"
              aria-label={t('How to assign')}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                margin: '-14px -14px 14px',
                borderBottom: `1px solid ${gw.line}`,
              }}
            >
              <AssignTab
                isActive={tab === 'auto'}
                onPress={() => setTab('auto')}
              >
                <BoltIcon />
                <Trans>Quick fill</Trans>
              </AssignTab>
              <AssignTab
                isActive={tab === 'manual'}
                onPress={() => setTab('manual')}
              >
                <Trans>By hand</Trans>
              </AssignTab>
            </div>
            {tab === 'auto' ? (
              <AutoAssignList
                month={month}
                preview={preview}
                selected={[]}
                onDone={() => setIsOpen(false)}
              />
            ) : (
              <ManualAssign
                month={month}
                toBudget={toBudget}
                defaultCategoryId={selectedCategoryId}
                onDone={() => setIsOpen(false)}
              />
            )}
          </GwPopover>
        </>
      )}
    </div>
  );
}

function AssignTab({
  isActive,
  onPress,
  children,
}: {
  isActive: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={isActive}
      onClick={onPress}
      className={css({
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        padding: '12px 0 10px',
        border: 0,
        borderBottom: `2px solid ${isActive ? gw.gold : 'transparent'}`,
        background: 'transparent',
        color: isActive ? gw.gold : gw.muted,
        font: 'inherit',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
        '&:hover': { color: isActive ? gw.gold : gw.text },
      })}
    >
      {children}
    </button>
  );
}

/** The month title opens a year of months to jump to, like YNAB. */
function MonthPicker({
  month,
  monthCount,
  bounds,
  onChangeMonth,
}: {
  month: string;
  /** With two months shown, the title names both. */
  monthCount: number;
  bounds: { start: string; end: string };
  onChangeMonth: (month: string) => void;
}) {
  const { t } = useTranslation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  const firstYear = Number(bounds.start.slice(0, 4));
  const lastYear = Number(bounds.end.slice(0, 4));
  const months = Array.from(
    { length: 12 },
    (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`,
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={t('Choose a month')}
        onClick={() => {
          setYear(Number(month.slice(0, 4)));
          setIsOpen(true);
        }}
        className={css({
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          padding: 0,
          border: 0,
          background: 'transparent',
          color: gw.text,
          font: 'inherit',
          cursor: 'pointer',
          '&:hover': { color: gw.gold },
        })}
      >
        <h1
          style={{
            margin: 0,
            fontSize: 22,
            fontWeight: 700,
            letterSpacing: '-0.02em',
            color: 'inherit',
            whiteSpace: 'nowrap',
          }}
        >
          {monthTitle(month, monthCount)}
        </h1>
        <ChevronDownIcon />
      </button>
      <GwPopover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="bottom start"
        width={260}
        style={{ padding: 14 }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 10,
          }}
        >
          <RoundButton
            label={t('Previous year')}
            isDisabled={year <= firstYear}
            onPress={() => setYear(year - 1)}
          >
            <ArrowIcon direction="left" />
          </RoundButton>
          <span style={{ fontWeight: 700, color: gw.text }}>{year}</span>
          <RoundButton
            label={t('Next year')}
            isDisabled={year >= lastYear}
            onPress={() => setYear(year + 1)}
          >
            <ArrowIcon direction="right" />
          </RoundButton>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 6,
          }}
        >
          {months.map(option => {
            const isCurrent = option === month;
            const isOutside = option < bounds.start || option > bounds.end;
            return (
              <button
                key={option}
                type="button"
                disabled={isOutside}
                aria-pressed={isCurrent}
                onClick={() => {
                  onChangeMonth(option);
                  setIsOpen(false);
                }}
                className={css({
                  minHeight: 34,
                  borderRadius: 8,
                  border: 0,
                  background: isCurrent ? gw.gold : gw.tile,
                  color: isCurrent ? gw.onGold : gw.text,
                  font: 'inherit',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                  '&:hover:not(:disabled)': {
                    background: isCurrent ? gw.goldHover : gw.tileHover,
                  },
                  '&:disabled': { opacity: 0.35, cursor: 'default' },
                })}
              >
                {monthUtils.format(option, 'MMM')}
              </button>
            );
          })}
        </div>
      </GwPopover>
    </>
  );
}

/** A note for the whole month, under its name, like YNAB's. */
/** "Dec 2026", or "Dec 2026 – Jan 2027" / "Nov – Dec 2026" with two months. */
function monthTitle(month: string, monthCount: number) {
  if (monthCount < 2) return monthUtils.format(month, 'MMM yyyy');
  const last = monthUtils.addMonths(month, monthCount - 1);
  const isSameYear = month.slice(0, 4) === last.slice(0, 4);
  return `${monthUtils.format(month, isSameYear ? 'MMM' : 'MMM yyyy')} – ${monthUtils.format(last, 'MMM yyyy')}`;
}

function MonthNote({
  month,
  showMonth,
}: {
  month: string;
  showMonth: boolean;
}) {
  const { t } = useTranslation();
  const id = `budget-${month}`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isEditing, setIsEditing] = useState(false);
  const note = useNotes(id);
  const firstLine = note?.split('\n')[0] ?? '';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        title={note ?? undefined}
        onClick={() => setIsEditing(true)}
        className={css({
          display: 'block',
          maxWidth: 220,
          padding: 0,
          border: 0,
          background: 'transparent',
          color: note ? gw.text : gw.muted,
          font: 'inherit',
          fontSize: 13,
          textAlign: 'left',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          cursor: 'pointer',
          '&:hover': { color: gw.gold },
        })}
      >
        {firstLine ||
          (showMonth
            ? t('Enter a note for {{month}}…', {
                month: monthUtils.format(month, 'MMMM'),
              })
            : t('Enter a note…'))}
      </button>
      <NoteEditor
        triggerRef={triggerRef}
        isOpen={isEditing}
        onOpenChange={setIsEditing}
        id={id}
        title={t('Note for {{month}}', {
          month: monthUtils.format(month, 'MMMM yyyy'),
        })}
      />
    </>
  );
}

type RoundButtonProps = {
  label: string;
  isDisabled?: boolean;
  onPress: () => void;
  children: ReactNode;
};

function RoundButton({
  label,
  isDisabled,
  onPress,
  children,
}: RoundButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={isDisabled}
      onClick={onPress}
      className={css({
        width: 34,
        height: 34,
        borderRadius: 999,
        border: `2px solid ${gw.lilac}`,
        background: 'transparent',
        color: gw.lilac,
        display: 'grid',
        placeItems: 'center',
        cursor: 'pointer',
        '&:disabled': { opacity: 0.35, cursor: 'default' },
        '&:hover:not(:disabled)': { background: gw.tile },
      })}
    >
      {children}
    </button>
  );
}

function ArrowIcon({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={direction === 'left' ? 'M15 18l-6-6 6-6' : 'M9 18l6-6-6-6'} />
    </svg>
  );
}
