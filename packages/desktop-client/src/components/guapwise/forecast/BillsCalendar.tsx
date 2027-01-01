import { useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { readTargets } from '@actual-app/core/shared/guapwise-targets';
import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';

import { ScheduledTransactionPopover } from '#components/guapwise/ScheduledTransactionPopover';
import { gw } from '#components/guapwise/tokens';
import { useSnoozed } from '#components/guapwise/useSnoozed';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { getFirstDayOfWeekIdx } from '#components/select/getFirstDayOfWeek';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { useSelector } from '#redux';

import { buildCalendar } from './calendarData';
import type {
  CalendarChip,
  CalendarDay,
  CategoryTargets,
} from './calendarData';
import { useOutlook } from './useOutlook';

/** How far ahead the calendar goes. */
const MAX_MONTHS_AHEAD = 12;

/** Every category's targets, with the category's name. */
function useCategoryTargets(): CategoryTargets[] {
  const synced = useSelector(state => state.prefs.synced);
  const { data: categories } = useCategories();
  const byId = new Map((categories?.list ?? []).map(each => [each.id, each]));
  const result: CategoryTargets[] = [];
  for (const [key, value] of Object.entries(synced)) {
    if (!key.startsWith('guapwise-target-')) continue;
    const category = byId.get(key.slice('guapwise-target-'.length));
    if (!category || category.hidden) continue;
    const targets = readTargets(typeof value === 'string' ? value : null);
    if (targets.length > 0) {
      result.push({ categoryId: category.id, name: category.name, targets });
    }
  }
  return result;
}

/**
 * The month as a calendar: scheduled bills, money coming in and targets
 * that fall due, each on its day, with the money left that evening.
 */
export function BillsCalendar({ accountIds }: { accountIds: string[] | null }) {
  const { t } = useTranslation();
  const thisMonth = monthUtils.currentMonth();
  const [month, setMonth] = useState(thisMonth);
  const monthsAhead = monthUtils.differenceInCalendarMonths(month, thisMonth);
  // The outlook runs from today: far enough to cover the whole month, and
  // the first bills of the next one.
  const { data: outlook } = useOutlook(monthsAhead + 2, accountIds);
  const targets = useCategoryTargets();
  const { ids: pausedIds } = useSnoozed(month);
  const [firstDayPref] = useSyncedPref('firstDayOfWeekIdx');
  const triggerRef = useRef<HTMLElement | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const weeks = outlook
    ? buildCalendar({
        outlook,
        month,
        accountIds,
        targets,
        pausedIds,
        today: monthUtils.currentDay(),
        firstDay: getFirstDayOfWeekIdx(firstDayPref),
      })
    : [];
  const { isNarrowWidth } = useResponsive();
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const open = (id: string, element: HTMLElement) => {
    triggerRef.current = element;
    setOpenId(id);
  };
  const weekdays = weeks[0]?.map(day => monthUtils.format(day.date, 'EEE'));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <ArrowButton
          label={t('Previous month')}
          isDisabled={month <= thisMonth}
          onPress={() => setMonth(monthUtils.subMonths(month, 1))}
          direction="left"
        />
        <h3
          style={{
            margin: 0,
            minWidth: isNarrowWidth ? 0 : 150,
            flex: isNarrowWidth ? 1 : undefined,
            textAlign: 'center',
            fontSize: 17,
            fontWeight: 700,
          }}
        >
          {monthUtils.format(month, 'MMMM yyyy')}
        </h3>
        <ArrowButton
          label={t('Next month')}
          isDisabled={monthsAhead >= MAX_MONTHS_AHEAD}
          onPress={() => setMonth(monthUtils.addMonths(month, 1))}
          direction="right"
        />
        {month !== thisMonth && !isNarrowWidth && (
          <button
            type="button"
            onClick={() => setMonth(thisMonth)}
            className={smallButtonClass}
          >
            <Trans>This month</Trans>
          </button>
        )}
        {!isNarrowWidth && <CalendarLegend />}
      </div>

      <div
        role="grid"
        aria-label={t('Bills calendar')}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
          gap: 4,
        }}
      >
        {weekdays?.map(name => (
          <div
            key={name}
            role="columnheader"
            style={{
              padding: isNarrowWidth ? '0 0 2px' : '0 8px 4px',
              textAlign: isNarrowWidth ? 'center' : undefined,
              fontSize: isNarrowWidth ? 11 : 12,
              fontWeight: 600,
              color: gw.muted,
              textTransform: 'uppercase',
              letterSpacing: 0.5,
            }}
          >
            {name}
          </div>
        ))}
        {weeks
          .flat()
          .map(day =>
            isNarrowWidth ? (
              <PhoneDay
                key={day.date}
                day={day}
                isPicked={day.date === pickedDate}
                onPick={() =>
                  setPickedDate(day.date === pickedDate ? null : day.date)
                }
              />
            ) : (
              <DayCell key={day.date} day={day} onOpen={open} />
            ),
          )}
      </div>
      {isNarrowWidth && outlook && (
        <PhoneDayList
          days={weeks
            .flat()
            .filter(day =>
              pickedDate && weeks.flat().some(each => each.date === pickedDate)
                ? day.date === pickedDate
                : day.isInMonth && !day.isPast && day.chips.length > 0,
            )}
          onOpen={open}
        />
      )}
      {!outlook && (
        <span style={{ fontSize: 13, color: gw.muted }}>
          <Trans>Loading…</Trans>
        </span>
      )}

      {openId && (
        <ScheduledTransactionPopover
          id={openId}
          triggerRef={triggerRef}
          isOpen
          onOpenChange={isOpen => {
            if (!isOpen) setOpenId(null);
          }}
        />
      )}
    </div>
  );
}

const DOT = { bill: gw.lilac, income: gw.green, target: gw.gold } as const;

/** A day on a phone: its number, and a dot for each thing that day. */
function PhoneDay({
  day,
  isPicked,
  onPick,
}: {
  day: CalendarDay;
  isPicked: boolean;
  onPick: () => void;
}) {
  return (
    <div role="gridcell">
      <button
        type="button"
        aria-label={monthUtils.format(day.date, 'EEEE d MMMM')}
        aria-pressed={isPicked}
        onClick={onPick}
        style={{
          width: '100%',
          height: 46,
          padding: 0,
          borderRadius: 13,
          border: `1.5px solid ${isPicked ? gw.gold : 'transparent'}`,
          background: day.isToday
            ? gw.goldSoft
            : day.isInMonth
              ? gw.surfaceRaised
              : 'transparent',
          color:
            day.short.length > 0 ? gw.red : day.isToday ? gw.gold : gw.text,
          opacity: day.isInMonth ? (day.isPast ? 0.5 : 1) : 0.3,
          font: 'inherit',
          fontSize: 14,
          fontWeight: 600,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
        }}
      >
        {monthUtils.getDay(day.date)}
        <span style={{ display: 'flex', gap: 3, height: 5 }}>
          {day.chips.slice(0, 3).map(chip => (
            <span
              key={chip.key}
              style={{
                width: 5,
                height: 5,
                borderRadius: 999,
                background: DOT[chip.kind],
              }}
            />
          ))}
        </span>
      </button>
    </div>
  );
}

/** Under the calendar on a phone: what is on the day tapped, or still to come. */
function PhoneDayList({
  days,
  onOpen,
}: {
  days: CalendarDay[];
  onOpen: (scheduleId: string, element: HTMLElement) => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  if (days.length === 0) {
    return (
      <span style={{ color: gw.muted, fontSize: 14 }}>
        <Trans>Nothing more planned this month.</Trans>
      </span>
    );
  }
  return days.map(day => (
    <div key={day.date} style={{ display: 'flex', flexDirection: 'column' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 12,
          padding: '4px 0',
          fontSize: 13,
          fontWeight: 600,
          color: gw.muted,
        }}
      >
        <span>{monthUtils.format(day.date, 'EEE d MMMM')}</span>
        {day.evening != null && (
          <span style={{ color: day.evening < 0 ? gw.red : gw.muted }}>
            <PrivacyFilter>
              {t('{{amount}} left', {
                amount: format(day.evening, 'financial-no-decimals'),
              })}
            </PrivacyFilter>
          </span>
        )}
      </div>
      {day.chips.map(chip => {
        const { scheduleId } = chip;
        return (
          <button
            key={chip.key}
            type="button"
            disabled={!scheduleId}
            onClick={event =>
              scheduleId && onOpen(scheduleId, event.currentTarget)
            }
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              minHeight: 44,
              padding: 0,
              border: 0,
              background: 'transparent',
              color: gw.text,
              font: 'inherit',
              fontSize: 15,
              fontWeight: 600,
              textAlign: 'left',
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                flexShrink: 0,
                borderRadius: 999,
                background: DOT[chip.kind],
              }}
            />
            <span style={{ flex: 1, minWidth: 0 }}>
              {chip.kind === 'target'
                ? t('Target due: {{name}}', { name: chip.name })
                : chip.name || t('Expected money')}
            </span>
            <span
              style={{
                color: chip.kind === 'income' ? gw.green : undefined,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <PrivacyFilter>{format(chip.amount, 'financial')}</PrivacyFilter>
            </span>
          </button>
        );
      })}
      {day.short.length > 0 && (
        <span style={{ fontSize: 13, fontWeight: 600, color: gw.red }}>
          {t('{{accounts}} below zero', { accounts: day.short.join(', ') })}
        </span>
      )}
    </div>
  ));
}

function DayCell({
  day,
  onOpen,
}: {
  day: CalendarDay;
  onOpen: (scheduleId: string, element: HTMLElement) => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  return (
    <div
      role="gridcell"
      aria-label={monthUtils.format(day.date, 'EEEE d MMMM')}
      style={{
        minHeight: 92,
        padding: 6,
        borderRadius: 10,
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        background: day.isInMonth ? gw.surfaceRaised : 'transparent',
        border: `1px solid ${day.isToday ? gw.gold : 'transparent'}`,
        opacity: day.isInMonth ? (day.isPast ? 0.5 : 1) : 0.25,
      }}
    >
      <span
        style={{
          fontSize: 12,
          fontWeight: day.isToday ? 700 : 500,
          color: day.isToday ? gw.gold : gw.muted,
        }}
      >
        {monthUtils.getDay(day.date)}
      </span>
      {day.chips.map(chip => (
        <Chip key={chip.key} chip={chip} onOpen={onOpen} />
      ))}
      {day.evening != null && (
        <span
          title={t('Money left in these accounts that evening')}
          style={{
            marginTop: 'auto',
            fontSize: 11,
            color: day.evening < 0 ? gw.red : gw.muted,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <PrivacyFilter>
            {t('{{amount}} left', {
              amount: format(day.evening, 'financial-no-decimals'),
            })}
          </PrivacyFilter>
        </span>
      )}
      {day.short.length > 0 && (
        <span style={{ fontSize: 11, fontWeight: 600, color: gw.red }}>
          {t('{{accounts}} below zero', { accounts: day.short.join(', ') })}
        </span>
      )}
    </div>
  );
}

function Chip({
  chip,
  onOpen,
}: {
  chip: CalendarChip;
  onOpen: (scheduleId: string, element: HTMLElement) => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const amount = format(chip.amount, 'financial-no-decimals');
  const title =
    chip.kind === 'target'
      ? t('Target due: {{name}}, {{amount}}', { name: chip.name, amount })
      : `${chip.name || t('Expected money')}: ${amount}`;
  const content = (
    <>
      <span
        style={{
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {chip.name || t('Expected money')}
      </span>
      <span style={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
        <PrivacyFilter>{amount}</PrivacyFilter>
      </span>
    </>
  );
  const className = chipClass[chip.kind];
  if (chip.scheduleId) {
    const scheduleId = chip.scheduleId;
    return (
      <button
        type="button"
        title={title}
        onClick={event => onOpen(scheduleId, event.currentTarget)}
        className={className}
      >
        {content}
      </button>
    );
  }
  return (
    <span title={title} className={className}>
      {content}
    </span>
  );
}

function CalendarLegend() {
  const { t } = useTranslation();
  const items: Array<[keyof typeof chipClass, string]> = [
    ['bill', t('Bill')],
    ['income', t('Money in')],
    ['target', t('Target due')],
  ];
  return (
    <div
      style={{
        marginLeft: 'auto',
        display: 'flex',
        gap: 8,
        alignItems: 'center',
      }}
    >
      {items.map(([kind, label]) => (
        <span key={kind} className={chipClass[kind]} style={{ width: 'auto' }}>
          {label}
        </span>
      ))}
    </div>
  );
}

function ArrowButton({
  label,
  direction,
  isDisabled,
  onPress,
}: {
  label: string;
  direction: 'left' | 'right';
  isDisabled: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={isDisabled}
      onClick={onPress}
      className={css({
        width: 32,
        height: 32,
        borderRadius: 999,
        border: `1.5px solid ${gw.lilac}`,
        background: 'transparent',
        color: gw.lilac,
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        '&:disabled': { opacity: 0.3, cursor: 'default' },
        '&:hover:not(:disabled)': { background: gw.lilacSoft },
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
      >
        <path d={direction === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
      </svg>
    </button>
  );
}

const smallButtonClass = css({
  height: 30,
  padding: '0 12px',
  borderRadius: 8,
  border: `1px solid ${gw.line}`,
  background: gw.tile,
  color: gw.text,
  font: 'inherit',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  '&:hover': { background: gw.tileHover },
});

const chipBase = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 6,
  width: '100%',
  boxSizing: 'border-box',
  padding: '2px 6px',
  borderRadius: 6,
  font: 'inherit',
  fontSize: 11.5,
  fontWeight: 600,
  lineHeight: 1.5,
  textAlign: 'left',
} as const;

const chipClass = {
  bill: css({
    ...chipBase,
    border: 0,
    background: gw.tile,
    color: gw.text,
    'button&': { cursor: 'pointer' },
    'button&:hover': { background: gw.tileHover },
  }),
  income: css({
    ...chipBase,
    border: 0,
    background: gw.greenSoft,
    color: gw.green,
    'button&': { cursor: 'pointer' },
    'button&:hover': { filter: 'brightness(1.2)' },
  }),
  target: css({
    ...chipBase,
    border: `1px dotted ${gw.gold}`,
    background: 'transparent',
    color: gw.gold,
  }),
};
