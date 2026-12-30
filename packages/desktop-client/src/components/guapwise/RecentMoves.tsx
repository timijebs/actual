import { useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';

import { useNotes } from '#hooks/useNotes';

import { GwPopover } from './GwPopover';
import { gw } from './tokens';

/**
 * YNAB's "Recent moves": every time money moves between categories this
 * month, a line is kept, newest first.
 */
export function RecentMoves({
  month,
  isIconOnly = false,
}: {
  month: string;
  /** Just the clock, with the name as a tooltip, where room is short. */
  isIconOnly?: boolean;
}) {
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
      <button
        ref={triggerRef}
        type="button"
        data-guide="money-moves"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={isIconOnly ? t('Money moves') : undefined}
        title={isIconOnly ? t('Money moves') : undefined}
        onClick={() => setIsOpen(true)}
        className={css({
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          minHeight: 30,
          padding: '0 8px',
          borderRadius: 8,
          border: 0,
          background: 'transparent',
          color: gw.text,
          font: 'inherit',
          fontSize: 14,
          fontWeight: 500,
          cursor: 'pointer',
          '&:hover': { background: gw.tile },
        })}
      >
        <ClockIcon />
        {!isIconOnly && <Trans>Money moves</Trans>}
      </button>
      <GwPopover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="bottom start"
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

function ClockIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M8 5v3.2l2 1.3"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
