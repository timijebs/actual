import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';

import { SidebarMenuButton, TitlebarActions } from '#components/Titlebar';
import { useNotes } from '#hooks/useNotes';

import { ForecastSwitch } from './forecast/ForecastControls';
import { GwPopover } from './GwPopover';
import { IconTile, iconTileClass, TILE_SIZE } from './IconTile';
import { NoteEditor } from './NoteEditor';
import { ChevronDownIcon } from './PlanTable';
import { gw } from './tokens';

type PlanHeaderProps = {
  month: string;
  /** The month the note and the side pane work on. */
  activeMonth: string;
  monthCount: number;
  canGoBack: boolean;
  canGoForward: boolean;
  /** The first and last months the budget has. */
  bounds: { start: string; end: string };
  /** Undo, Redo and the Budget's other small tools. */
  toolbar: ReactNode;
  onChangeMonth: (month: string) => void;
  onChangeMonthCount: (count: number) => void;
};

/**
 * The Budget's top row: the month on the left, the tools on the right. It
 * wraps onto a second line when the window is too small for both.
 */
export function PlanHeader({
  month,
  activeMonth,
  monthCount,
  canGoBack,
  canGoForward,
  bounds,
  toolbar,
  onChangeMonth,
  onChangeMonthCount,
}: PlanHeaderProps) {
  const { t } = useTranslation();
  const currentMonth = monthUtils.currentMonth();

  return (
    <header
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '10px 14px',
      }}
    >
      <SidebarMenuButton />
      {/* In front of the name, so a longer month never pushes them away */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <IconTile
          icon="left"
          label={t('Previous month')}
          disabled={!canGoBack}
          onClick={() => onChangeMonth(monthUtils.subMonths(month, 1))}
        />
        <IconTile
          icon="right"
          label={t('Next month')}
          guide="next-month"
          disabled={!canGoForward}
          onClick={() => onChangeMonth(monthUtils.addMonths(month, 1))}
        />
      </div>
      <div style={{ minWidth: 0 }}>
        <MonthPicker
          month={month}
          monthCount={monthCount}
          bounds={bounds}
          onChangeMonth={onChangeMonth}
        />
        <MonthNote month={activeMonth} showMonth={monthCount > 1} />
      </div>
      {month !== currentMonth && (
        <button
          type="button"
          onClick={() => onChangeMonth(currentMonth)}
          className={iconTileClass}
          style={{ padding: '0 12px', color: gw.gold }}
        >
          <Trans>Today</Trans>
        </button>
      )}

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: '10px 14px',
          marginLeft: 'auto',
        }}
      >
        <ForecastSwitch
          shownMonth={monthUtils.addMonths(month, monthCount - 1)}
        />
        <MonthsShown count={monthCount} onChange={onChangeMonthCount} />
        {toolbar}
        <TitlebarActions />
      </div>
    </header>
  );
}

/** One month or two, side by side. */
function MonthsShown({
  count,
  onChange,
}: {
  count: number;
  onChange: (count: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="group"
      aria-label={t('Months shown')}
      data-guide="months-shown"
      style={{
        display: 'flex',
        flexShrink: 0,
        boxSizing: 'border-box',
        height: TILE_SIZE,
        padding: 3,
        borderRadius: 11,
        background: gw.surface,
      }}
    >
      {[1, 2].map(option => {
        const isOn = option === count;
        const label =
          option === 1
            ? t('Show 1 month')
            : t('Show {{count}} months', { count: option });
        return (
          <button
            key={option}
            type="button"
            aria-pressed={isOn}
            aria-label={label}
            title={label}
            onClick={() => onChange(option)}
            className={css({
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              width: 34,
              padding: 0,
              borderRadius: 8,
              border: 0,
              background: isOn ? gw.tile : 'transparent',
              color: isOn ? gw.text : gw.muted,
              cursor: 'pointer',
              '&:hover': { color: gw.text },
            })}
          >
            {/* One page, or two next to each other */}
            {Array.from({ length: option }, (_, index) => (
              <span
                key={index}
                aria-hidden="true"
                style={{
                  width: option === 1 ? 13 : 8,
                  height: 12,
                  boxSizing: 'border-box',
                  borderRadius: 3,
                  border: '2px solid currentColor',
                }}
              />
            ))}
          </button>
        );
      })}
    </div>
  );
}

/** The month's name opens a year of months to jump to. */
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
            fontSize: 24,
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
          <IconTile
            icon="left"
            label={t('Previous year')}
            disabled={year <= firstYear}
            onClick={() => setYear(year - 1)}
          />
          <span style={{ fontWeight: 700, color: gw.text }}>{year}</span>
          <IconTile
            icon="right"
            label={t('Next year')}
            disabled={year >= lastYear}
            onClick={() => setYear(year + 1)}
          />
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

/** "December 2026", or "Dec 2026 – Jan 2027" / "Nov – Dec 2026" with two months. */
function monthTitle(month: string, monthCount: number) {
  if (monthCount < 2) return monthUtils.format(month, 'MMMM yyyy');
  const last = monthUtils.addMonths(month, monthCount - 1);
  const isSameYear = month.slice(0, 4) === last.slice(0, 4);
  return `${monthUtils.format(month, isSameYear ? 'MMM' : 'MMM yyyy')} – ${monthUtils.format(last, 'MMM yyyy')}`;
}

/** A note for the whole month, under its name. */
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
          maxWidth: 260,
          marginTop: 1,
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
