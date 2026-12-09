import { Trans, useTranslation } from 'react-i18next';

import { css } from '@emotion/css';

import { Card } from '#components/guapwise/SideCards';
import { gw } from '#components/guapwise/tokens';
import { useNavigate } from '#hooks/useNavigate';

import { OutlookChart } from './OutlookChart';
import { summarizeOutlook } from './outlookData';
import {
  EverydaySwitch,
  MonthsAhead,
  OutlookHeadline,
  useOutlookEveryday,
  useOutlookMonths,
} from './OutlookParts';
import { useOutlook } from './useOutlook';

/**
 * Forecast side pane, readable at a glance: "will I run short?". One
 * sentence, one line for all the money together (expected pay and everyday
 * spending counted), and the lowest point marked on it.
 */
export function OutlookCard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [months, setMonths] = useOutlookMonths();
  const [everyday, setEveryday] = useOutlookEveryday();
  const { data: outlook } = useOutlook(months, null, everyday);

  return (
    <Card
      title={t('Will I run short?')}
      action={<MonthsAhead value={months} onChange={setMonths} compact />}
    >
      {outlook ? (
        outlook.accounts.length === 0 ? (
          <span style={{ fontSize: 13, color: gw.muted }}>
            <Trans>No accounts to follow yet.</Trans>
          </span>
        ) : (
          <>
            <OutlookHeadline summary={summarizeOutlook(outlook)} large />
            <OutlookChart
              outlook={outlook}
              view="glance"
              height={130}
              compact
            />
            {!outlook.rows.some(row =>
              row.moves.some(move => move.amount > 0),
            ) && (
              <span style={{ fontSize: 13, color: gw.muted }}>
                <Trans>
                  No money is expected in this period, so the line can only go
                  down. Add your pay as expected money above.
                </Trans>
              </span>
            )}
            <EverydaySwitch
              on={everyday}
              onChange={setEveryday}
              everyday={outlook.everyday}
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
              <Trans>See each account</Trans>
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
