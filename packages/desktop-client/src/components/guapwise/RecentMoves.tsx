import { useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';

import { useNotes } from '#hooks/useNotes';

import { GwPopover } from './GwPopover';
import { IconTile } from './IconTile';
import { gw } from './tokens';

/**
 * YNAB's "Recent moves": every time money moves between categories this
 * month, a line is kept, newest first.
 */
export function RecentMoves({ month }: { month: string }) {
  const { t } = useTranslation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const note = useNotes(`budget-moves-${month}`);
  const moves = (note ?? '')
    .split('\n')
    .map(line => line.replace(/^-\s*/, '').trim())
    .filter(Boolean)
    .reverse();

  return (
    <>
      <IconTile
        ref={triggerRef}
        icon="clock"
        label={t('Money moves')}
        guide="money-moves"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(true)}
      />
      <GwPopover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="bottom end"
        width={360}
        maxHeight={400}
        style={{ padding: 14 }}
      >
        <h3 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 700 }}>
          {t('Moves in {{month}}', {
            month: monthUtils.format(month, 'MMMM yyyy'),
          })}
        </h3>
        {moves.length === 0 ? (
          <p style={{ margin: 0, fontSize: 14, color: gw.muted }}>
            <Trans>
              No money moved between categories yet. Moves made from a
              category's Available amount show up here.
            </Trans>
          </p>
        ) : (
          <ul
            style={{
              margin: 0,
              padding: 0,
              listStyle: 'none',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            {moves.map((move, index) => (
              <li
                key={`${index}-${move}`}
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: gw.tile,
                  fontSize: 13,
                }}
              >
                {move}
              </li>
            ))}
          </ul>
        )}
      </GwPopover>
    </>
  );
}
