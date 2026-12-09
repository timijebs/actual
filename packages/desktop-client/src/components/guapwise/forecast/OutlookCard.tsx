import { Trans, useTranslation } from 'react-i18next';

import { css } from '@emotion/css';

import { LegendChips } from '#components/guapwise/reflect/ReflectParts';
import { Card } from '#components/guapwise/SideCards';
import { gw } from '#components/guapwise/tokens';
import { useNavigate } from '#hooks/useNavigate';

import { OutlookChart, outlookColors } from './OutlookChart';
import { summarizeOutlook } from './outlookData';
import { MonthsAhead, OutlookHeadline, useOutlookMonths } from './OutlookParts';
import { useOutlook } from './useOutlook';

/**
 * Forecast side pane: when each account runs low, with the money you
 * expect already in. Catches a cash crunch the categories do not show.
 */
export function OutlookCard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [months, setMonths] = useOutlookMonths();
  const { data: outlook } = useOutlook(months);

  return (
    <Card title={t('Balance outlook')}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <MonthsAhead value={months} onChange={setMonths} compact />
        <span style={{ fontSize: 13, color: gw.muted }}>
          {t('months ahead')}
        </span>
      </div>
      {outlook ? (
        outlook.accounts.length === 0 ? (
          <span style={{ fontSize: 13, color: gw.muted }}>
            <Trans>No accounts to follow yet.</Trans>
          </span>
        ) : (
          <>
            <OutlookHeadline summary={summarizeOutlook(outlook)} />
            <OutlookChart outlook={outlook} height={150} compact />
            <LegendChips
              items={outlook.accounts.map(account => ({
                label: account.name,
                color: outlookColors(outlook).get(account.id) ?? gw.muted,
                kind: 'line' as const,
              }))}
            />
            <button
              type="button"
              onClick={() => navigate('/reports?tab=outlook')}
              className={css({
                alignSelf: 'flex-start',
                padding: '4px 0',
                border: 0,
                background: 'transparent',
                color: gw.lilac,
                font: 'inherit',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                '&:hover': { textDecoration: 'underline' },
              })}
            >
              <Trans>See the full outlook</Trans>
            </button>
          </>
        )
      ) : (
        <span style={{ fontSize: 13, color: gw.muted }}>
          <Trans>Loading…</Trans>
        </span>
      )}
    </Card>
  );
}
