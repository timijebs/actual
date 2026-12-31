import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import { useQuery } from '@tanstack/react-query';

import { budgetBoundsQueries } from '#budget';
import { gw } from '#components/guapwise/tokens';
import { useLocale } from '#hooks/useLocale';
import { useLocalPref } from '#hooks/useLocalPref';
import { useNotes } from '#hooks/useNotes';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import { PhoneSheet } from './PhoneSheet';
import {
  IconButton,
  LinkRow,
  PhoneCard,
  phoneRowClass,
  pressable,
  WideButton,
} from './ui';
import { useCategoryMenus } from './useCategoryMenus';

/**
 * Opened from the month's name: jump to any month, and the things that
 * belong to the month or to the list of categories.
 */
export function MonthSheet({
  month,
  onEditOrder,
}: {
  month: string;
  onEditOrder: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const dispatch = useDispatch();
  const { data: bounds } = useQuery(budgetBoundsQueries.bounds());
  const [, setMonth] = useLocalPref('budget.startMonth');
  const [showHidden = false, setShowHidden] = useLocalPref(
    'budget.showHiddenCategories',
  );
  const { addGroup, editMonthNote } = useCategoryMenus();
  const note = useNotes(`budget-${month}`);
  const moves = readMoves(useNotes(`budget-moves-${month}`));
  const [year, setYear] = useState(month.slice(0, 4));
  const [showsMoves, setShowsMoves] = useState(false);
  const today = monthUtils.currentMonth();
  const start = bounds?.start ?? month;
  const end = bounds?.end ?? month;
  const name = monthUtils.format(month, 'MMMM yyyy', locale);

  if (showsMoves) {
    return (
      <PhoneSheet
        name="guapwise-phone-month"
        title={t('Money moves in {{month}}', { month: name })}
      >
        {() => (
          <>
            {moves.length === 0 ? (
              <p style={{ margin: 0, color: gw.muted, textAlign: 'center' }}>
                <Trans>No money moved between categories yet.</Trans>
              </p>
            ) : (
              <PhoneCard>
                {moves.map((move, index) => (
                  <div
                    key={`${index}-${move}`}
                    className={phoneRowClass}
                    style={{ minHeight: 52, fontSize: 15 }}
                  >
                    {move}
                  </div>
                ))}
              </PhoneCard>
            )}
            <WideButton onClick={() => setShowsMoves(false)}>
              <Trans>Back</Trans>
            </WideButton>
          </>
        )}
      </PhoneSheet>
    );
  }

  return (
    <PhoneSheet name="guapwise-phone-month" title={t('Choose a month')}>
      {({ close }) => (
        <>
          <PhoneCard style={{ padding: 14 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <IconButton
                icon="left"
                label={t('Previous year')}
                disabled={year <= start.slice(0, 4)}
                onClick={() => setYear(String(Number(year) - 1))}
              />
              <span style={{ fontSize: 18, fontWeight: 600 }}>{year}</span>
              <IconButton
                icon="right"
                label={t('Next year')}
                disabled={year >= end.slice(0, 4)}
                onClick={() => setYear(String(Number(year) + 1))}
              />
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                gap: 8,
                marginTop: 10,
              }}
            >
              {Array.from({ length: 12 }, (_, index) => {
                const each = `${year}-${String(index + 1).padStart(2, '0')}`;
                const isShown = each === month;
                return (
                  <button
                    key={each}
                    type="button"
                    aria-label={monthUtils.format(each, 'MMMM yyyy', locale)}
                    aria-current={isShown ? 'date' : undefined}
                    disabled={each < start || each > end}
                    onClick={() => {
                      setMonth(each);
                      close();
                    }}
                    className={pressable}
                    style={{
                      height: 46,
                      borderRadius: 14,
                      textAlign: 'center',
                      fontSize: 15,
                      fontWeight: 600,
                      background: isShown ? gw.gold : gw.surfaceRaised,
                      color: isShown
                        ? gw.onGold
                        : each === today
                          ? gw.gold
                          : gw.text,
                    }}
                  >
                    {monthUtils.format(each, 'MMM', locale)}
                  </button>
                );
              })}
            </div>
            {month !== today && (
              <WideButton
                onClick={() => {
                  setMonth(today);
                  close();
                }}
                style={{ width: '100%', marginTop: 12, minHeight: 46 }}
              >
                <Trans>Go to this month</Trans>
              </WideButton>
            )}
          </PhoneCard>

          <PhoneCard>
            <LinkRow
              icon="bolt"
              title={t('Quick fill')}
              note={t('Fill every category at once')}
              onClick={() =>
                dispatch(
                  pushModal({
                    modal: {
                      name: 'guapwise-mobile-quick-fill',
                      options: { month },
                    },
                  }),
                )
              }
            />
            <LinkRow
              icon="note"
              title={t('Note for {{month}}', {
                month: monthUtils.format(month, 'MMMM', locale),
              })}
              note={note || t('Nothing noted for this month.')}
              onClick={() => editMonthNote(month)}
            />
            <LinkRow
              icon="move"
              title={t('Money moves')}
              note={
                moves.length === 0
                  ? t('None this month')
                  : moves.length === 1
                    ? t('1 this month')
                    : t('{{number}} this month', { number: moves.length })
              }
              onClick={() => setShowsMoves(true)}
            />
          </PhoneCard>

          <PhoneCard>
            <LinkRow
              icon="pencil"
              title={t('Edit categories')}
              note={t('Order, names, add and delete')}
              onClick={() => {
                close();
                onEditOrder();
              }}
            />
            <LinkRow
              icon="plus"
              title={t('Add a group')}
              onClick={() => {
                close();
                addGroup();
              }}
            />
            <LinkRow
              icon="eye"
              title={
                showHidden
                  ? t('Put hidden categories away')
                  : t('Show hidden categories')
              }
              hasArrow={false}
              onClick={() => {
                setShowHidden(!showHidden);
                close();
              }}
            />
          </PhoneCard>
        </>
      )}
    </PhoneSheet>
  );
}

/** The month's moves, newest first, from the note the engine keeps. */
function readMoves(note: string | null | undefined) {
  return (note ?? '')
    .split('\n')
    .map(line => line.replace(/^-\s*/, '').trim())
    .filter(Boolean)
    .reverse();
}
