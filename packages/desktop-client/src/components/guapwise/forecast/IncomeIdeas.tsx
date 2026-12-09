import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';
import { useQuery } from '@tanstack/react-query';

import { GwPopover } from '#components/guapwise/GwPopover';
import { gw } from '#components/guapwise/tokens';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';

import { setForecastStatus, useForecast } from './forecastStore';

type IncomeIdeas = NonNullable<ReturnType<typeof useIdeasQuery>['data']>;

function useIdeasQuery() {
  const { status } = useForecast();
  const addedKey = status.inflows
    .map(inflow => `${inflow.id}:${inflow.scheduleId ?? ''}`)
    .join('|');
  return useQuery({
    queryKey: ['guapwise-income-ideas', addedKey],
    queryFn: () => send('guapwise/income-suggestions'),
  });
}

/** The suggestions, or null while loading or when there is nothing to offer. */
export function useIncomeIdeas(): IncomeIdeas | null {
  const { data } = useIdeasQuery();
  if (!data || (data.scheduled.length === 0 && !data.typical)) {
    return null;
  }
  return data;
}

/**
 * A small button on the Expected money card that suggests money to add:
 * the next scheduled inflows (one tap each) and the average of the last
 * months' income. Hidden when there is nothing to suggest, and, with
 * `hideWhenNarrow`, in a narrow header (the same ideas then sit under the
 * list of what was added).
 */
export function IncomeIdeasButton({
  date,
  hideWhenNarrow = false,
}: {
  date: string;
  hideWhenNarrow?: boolean;
}) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const ideas = useIncomeIdeas();

  if (!ideas) {
    return null;
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={t('Ideas for expected money')}
        aria-haspopup="dialog"
        title={t('Ideas for expected money')}
        onClick={() => setIsOpen(true)}
        className={css({
          flexShrink: 0,
          display: 'grid',
          placeItems: 'center',
          width: 30,
          height: 30,
          borderRadius: 999,
          border: 0,
          background: 'transparent',
          color: gw.gold,
          cursor: 'pointer',
          '&:hover': { background: gw.tile },
          // The header is a size container (see PlanHeader)
          ...(hideWhenNarrow && {
            '@container (max-width: 600px)': { display: 'none' },
          }),
        })}
      >
        <SparkleIcon />
      </button>
      <GwPopover
        triggerRef={buttonRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="bottom"
        width={360}
        maxHeight={420}
      >
        <IncomeIdeasSections ideas={ideas} date={date} />
      </GwPopover>
    </>
  );
}

/** The suggestion rows: scheduled income first, then the typical income. */
export function IncomeIdeasSections({
  ideas,
  date,
}: {
  ideas: IncomeIdeas;
  date: string;
}) {
  const { t } = useTranslation();
  const format = useFormat();

  async function add(idea: {
    amount: number;
    date: string;
    label: string;
    scheduleId?: string;
  }) {
    setForecastStatus(await send('guapwise/forecast-add-inflow', idea));
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {ideas.scheduled.length > 0 && (
        <>
          <Heading>
            <Trans>Scheduled income</Trans>
          </Heading>
          {ideas.scheduled.map(idea => (
            <IdeaRow
              key={idea.scheduleId}
              title={idea.name || t('Scheduled income')}
              note={t('{{date}} · {{account}}', {
                date: monthUtils.format(idea.date, 'd MMM'),
                account: idea.accountName,
              })}
              amount={format(idea.amount, 'financial')}
              onAdd={() =>
                add({
                  amount: idea.amount,
                  date: idea.date,
                  label: idea.name || t('Scheduled income'),
                  scheduleId: idea.scheduleId,
                })
              }
            />
          ))}
        </>
      )}
      {ideas.typical && (
        <>
          <Heading>
            <Trans>Typical income</Trans>
          </Heading>
          <IdeaRow
            title={t('Typical income')}
            note={
              ideas.typical.months === 1
                ? t('What came in last month')
                : t('Average of your last {{months}} months', {
                    months: ideas.typical.months,
                  })
            }
            amount={format(ideas.typical.amount, 'financial')}
            onAdd={() =>
              add({
                amount: ideas.typical!.amount,
                date,
                label: t('Typical income'),
              })
            }
          />
        </>
      )}
    </div>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        fontSize: 12,
        fontWeight: 600,
        color: gw.muted,
        textTransform: 'uppercase',
        letterSpacing: 0.4,
        padding: '2px 4px 0',
      }}
    >
      {children}
    </div>
  );
}

function IdeaRow({
  title,
  note,
  amount,
  onAdd,
}: {
  title: string;
  note: string;
  amount: string;
  onAdd: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '6px 6px 6px 10px',
        borderRadius: 10,
        background: gw.tile,
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 14,
            fontWeight: 600,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {title}
        </div>
        <div style={{ fontSize: 12, color: gw.muted }}>{note}</div>
      </div>
      <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
        <PrivacyFilter>{amount}</PrivacyFilter>
      </span>
      <button
        type="button"
        aria-label={t('Add {{title}} as expected money', { title })}
        onClick={onAdd}
        className={css({
          flexShrink: 0,
          display: 'grid',
          placeItems: 'center',
          width: 30,
          height: 30,
          borderRadius: 999,
          border: 0,
          background: gw.gold,
          color: gw.onGold,
          cursor: 'pointer',
          '&:hover': { background: gw.goldHover },
        })}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path
            d="M6 1v10M1 6h10"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  );
}

function SparkleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M8 1.5l1.4 4.1 4.1 1.4-4.1 1.4L8 12.5 6.6 8.4 2.5 7l4.1-1.4L8 1.5zM13 11l.6 1.4L15 13l-1.4.6L13 15l-.6-1.4L11 13l1.4-.6L13 11z"
        fill="currentColor"
      />
    </svg>
  );
}
