import { useState } from 'react';
import type { ReactNode } from 'react';
import { useSwipeable } from 'react-swipeable';

import { css, keyframes } from '@emotion/css';

import { gw } from '#components/guapwise/tokens';
import { useAccounts } from '#hooks/useAccounts';
import { useNavigate } from '#hooks/useNavigate';

import { accountsInOrder, neighbour } from './accountOrder';

/** How far a finger goes before it counts as a swipe to the next account. */
const FAR_ENOUGH = 50;

/** More dots than this say nothing any more. */
const MOST_DOTS = 12;

const slideIn = keyframes({
  from: { opacity: 0, transform: 'translateX(var(--from))' },
  to: { opacity: 1, transform: 'none' },
});

const slidingClass = css({
  '@media (prefers-reduced-motion: no-preference)': {
    animation: `${slideIn} 180ms ease-out`,
  },
});

/**
 * Swiping the top of an account's screen goes to the account before or after
 * it, in the order of the Accounts screen. The way back still leads to where
 * you came from, not through every account you passed.
 */
export function useAccountSwipe(accountId: string | undefined) {
  const navigate = useNavigate();
  const { data: accounts = [] } = useAccounts();
  const ids = accountsInOrder(accounts).map(account => account.id);
  const [drag, setDrag] = useState(0);
  const [from, setFrom] = useState(0);

  function go(step: 1 | -1) {
    const next = neighbour(ids, accountId, step);
    if (next) {
      setFrom(step * 60);
      void navigate(`/accounts/${next}`, { replace: true });
    }
  }

  const swipe = useSwipeable({
    onSwiping: ({ deltaX, dir }) => {
      if ((dir === 'Left' || dir === 'Right') && neighbour(ids, accountId, 1)) {
        setDrag(deltaX);
      }
    },
    onSwiped: ({ deltaX, dir }) => {
      setDrag(0);
      if (
        (dir === 'Left' || dir === 'Right') &&
        Math.abs(deltaX) > FAR_ENOUGH
      ) {
        go(deltaX < 0 ? 1 : -1);
      }
    },
    // Or the page scrolls along, and the name counts it as a tap
    preventScrollOnSwipe: true,
  });

  return { swipe, ids, drag, from };
}

/** The name at the top: it follows the finger, with a dot for each account. */
export function SwipingTitle({
  accountId,
  ids,
  drag,
  from,
  children,
}: {
  accountId: string | undefined;
  ids: string[];
  drag: number;
  from: number;
  children: ReactNode;
}) {
  const hasDots = ids.length > 1 && ids.length <= MOST_DOTS;
  return (
    <span style={{ position: 'relative', display: 'block', minWidth: 0 }}>
      <span
        key={accountId}
        className={slidingClass}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          // Room for the dots, also under a plain name
          minHeight: 44,
          // Where the new name slides in from
          ['--from' as string]: `${from}px`,
          transform: drag ? `translateX(${drag / 2}px)` : undefined,
          opacity: drag ? Math.max(0.3, 1 - Math.abs(drag) / 200) : undefined,
        }}
      >
        {children}
      </span>
      {hasDots && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 1,
            display: 'flex',
            gap: 4,
            transform: 'translateX(-50%)',
          }}
        >
          {ids.map(id => (
            <span
              key={id}
              style={{
                width: 4,
                height: 4,
                borderRadius: 999,
                background: id === accountId ? gw.gold : gw.tileHover,
              }}
            />
          ))}
        </span>
      )}
    </span>
  );
}
