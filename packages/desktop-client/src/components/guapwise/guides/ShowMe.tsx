import { useEffect, useEffectEvent, useState } from 'react';
import { createPortal } from 'react-dom';
import { Trans, useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';

import { gw } from '#components/guapwise/tokens';
import { useAccounts } from '#hooks/useAccounts';
import { useNavigate } from '#hooks/useNavigate';

import { GuideButton } from './GuideButton';
import { goToShowMeStep, stopShowMe, useGuideStore } from './guideStore';
import { GUIDE_TARGETS, useShowMeSteps } from './showMe';
import type { GuideTarget, ShowMeStep } from './showMe';

/** How long a screen gets to load before the target counts as missing. */
const GIVE_UP_MS = 5000;
/** The same on a screen that is already open: only a pop-up has to appear. */
const GIVE_UP_SAME_SCREEN_MS = 1200;
/** How long a screen that just opened may still move things around. */
const LOADING_MS = 2000;
/** How long a target may be gone before the last step counts as finished. */
const FINISHED_MS = 500;
const CAPTION_WIDTH = 310;
/** What a phone's title bar and bottom bar take, with some room. */
const PHONE_BAR = 90;
/** Room the caption needs above or below what it points at. */
const CAPTION_ROOM = 190;

type Box = { top: number; left: number; width: number; height: number };

/** What an open pop-up hides from everybody: the screen behind it. */
const BEHIND = '[aria-hidden="true"], [inert]';

/**
 * The first one on screen: hidden and folded-away copies are passed over, and
 * so is what lies behind an open pop-up.
 */
function findTarget(
  target: GuideTarget,
  { isBehind = false }: { isBehind?: boolean } = {},
): HTMLElement | null {
  const found = document.querySelectorAll<HTMLElement>(GUIDE_TARGETS[target]);
  for (const element of found) {
    const { width, height } = element.getBoundingClientRect();
    if (
      width > 0 &&
      height > 0 &&
      (element.closest(BEHIND) !== null) === isBehind
    ) {
      return element;
    }
  }
  return null;
}

/** Closes a pop-up a step opened, unless the next step is inside it too. */
function closePopUpOf(step: ShowMeStep, next: ShowMeStep | undefined) {
  const popUp = findTarget(step.target)?.closest('[role="dialog"]');
  if (!popUp || !next) return;
  const following = findTarget(next.target);
  if (following && popUp.contains(following)) return;
  popUp.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
  );
}

/** "Show me": points at the real buttons, one step at a time. */
export function ShowMe() {
  const { show } = useGuideStore();
  const { isNarrowWidth } = useResponsive();
  const scripts = useShowMeSteps(isNarrowWidth);
  const steps = show ? scripts[show.id] : undefined;
  const step = show && steps ? steps[show.step] : undefined;

  if (!show || !steps || !step) {
    return null;
  }
  return createPortal(
    <Spotlight
      key={`${show.id}-${show.step}`}
      isDemo={show.id.startsWith('demo-')}
      step={step}
      next={steps[show.step + 1]}
      index={show.step}
      count={steps.length}
    />,
    document.body,
  );
}

function Spotlight({
  isDemo,
  step,
  next,
  index,
  count,
}: {
  /** Part of the demo's guide, where Skip goes on to the next thing to try. */
  isDemo: boolean;
  step: ShowMeStep;
  next: ShowMeStep | undefined;
  index: number;
  count: number;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { isNarrowWidth } = useResponsive();
  const { data: accounts } = useAccounts();
  const [box, setBox] = useState<Box | null>(null);
  const [isMissing, setIsMissing] = useState(false);

  // Something to do, rather than to read
  const isTask = step.isClick || step.isTask;

  const openAccounts = accounts?.filter(account => !account.closed) ?? [];
  const firstAccount =
    openAccounts.find(account => !account.offbudget) ?? openAccounts[0];

  function stop(how: 'stopped' | 'read' | 'used' = 'stopped') {
    stopShowMe({ isPhone: isNarrowWidth, how });
  }

  function moveOn(how: 'read' | 'used') {
    if (next) {
      goToShowMeStep(index + 1);
    } else {
      stop(how);
    }
  }

  const openScreen = useEffectEvent(() => {
    if (!step.go) return;
    if (step.go === 'account') {
      const isOnAccount = /^\/accounts\/[^/]+/.test(location.pathname);
      if (!isOnAccount && firstAccount) {
        void navigate(`/accounts/${firstAccount.id}`);
      }
      return;
    }
    const path = step.tab ? `${step.go}?tab=${step.tab}` : step.go;
    if (step.tab || location.pathname !== step.go) {
      void navigate(path);
    }
  });

  const onTargetClick = useEffectEvent((event: MouseEvent) => {
    if (
      step.isClick &&
      // Otherwise it moves on once that is really open (see below)
      !step.opens &&
      event.target instanceof Element &&
      // Another row than the one pointed at does just as well
      event.target.closest(GUIDE_TARGETS[step.target])
    ) {
      // The click does its own work first
      setTimeout(() => moveOn('used'), 200);
    }
  });

  // Open already, or opened by the click: a click that did something else,
  // such as opening a list in the same row, leaves the step as it is.
  const passOverIfOpen = useEffectEvent(() => {
    if (step.isClick && step.opens && findTarget(step.opens)) {
      moveOn('used');
      return true;
    }
    return false;
  });

  // The last thing pointed at is gone after it was used, such as a form that
  // was sent: there is nothing left to show.
  // In the demo that goes for every step: its guide points at it again.
  const finishIfLast = useEffectEvent(() => {
    if (!next || isDemo) {
      stop('used');
    }
  });

  const isShowing = useEffectEvent(() => box !== null || isMissing);

  useEffect(() => {
    openScreen();
  }, []);

  // Follows the target every frame: screens load, scroll and resize.
  useEffect(() => {
    const startedAt = performance.now();
    let frame = 0;
    let isFound = false;
    let lostAt: number | null = null;
    const giveUpMs = step.go ? GIVE_UP_MS : GIVE_UP_SAME_SCREEN_MS;
    const follow = () => {
      if (passOverIfOpen()) {
        return;
      }
      const element = findTarget(step.target);
      if (element) {
        lostAt = null;
        const { top, left, width, height } = element.getBoundingClientRect();
        // Again while the screen is still loading: what comes in above it can
        // push it out of view
        const isLoading = performance.now() - startedAt < LOADING_MS;
        if (
          !isFound ||
          (isLoading && (top + height > window.innerHeight || top < 0))
        ) {
          isFound = true;
          // On a phone the bars at the top and bottom lie over the page
          const isUnderBar =
            isNarrowWidth &&
            (top < PHONE_BAR || top + height > window.innerHeight - PHONE_BAR);
          element.scrollIntoView({
            block: isUnderBar ? 'center' : 'nearest',
            inline: 'nearest',
          });
        }
        setIsMissing(false);
        setBox(old =>
          old?.top === top &&
          old.left === left &&
          old.width === width &&
          old.height === height
            ? old
            : { top, left, width, height },
        );
      } else {
        setBox(null);
        // They opened something else on top: wait until that is closed
        if (findTarget(step.target, { isBehind: true })) {
          lostAt = null;
          setIsMissing(false);
          frame = requestAnimationFrame(follow);
          return;
        }
        lostAt ??= performance.now();
        if (isFound && performance.now() - lostAt > FINISHED_MS) {
          finishIfLast();
        }
        if (isFound || performance.now() - startedAt > giveUpMs) {
          setIsMissing(true);
        }
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [step.target, step.go, isNarrowWidth]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => onTargetClick(event);
    const onKeyDown = (event: KeyboardEvent) => {
      // While it waits behind something else, Escape closes only that
      if (event.key === 'Escape' && event.isTrusted && isShowing()) {
        stopShowMe({ isPhone: isNarrowWidth });
      }
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [isNarrowWidth]);

  if (!box && !isMissing) {
    return null;
  }

  return (
    <div
      data-react-aria-top-layer="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 200000,
        pointerEvents: 'none',
        fontFamily: gw.font,
      }}
    >
      {box && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            top: box.top - 6,
            left: box.left - 6,
            width: box.width + 12,
            height: box.height + 12,
            borderRadius: 12,
            boxShadow: `0 0 0 3px ${gw.gold}, 0 0 24px 6px ${gw.goldGlow}, 0 0 0 200vmax ${gw.backdrop}`,
            transition: 'all 160ms ease',
          }}
        />
      )}
      <div
        role="dialog"
        aria-label={t('Show me')}
        aria-live="polite"
        // Pressing its buttons mustn't take the focus from an open pop-up,
        // which would close it
        onMouseDown={event => event.preventDefault()}
        style={{
          position: 'fixed',
          ...captionPlace(box),
          boxSizing: 'border-box',
          width: CAPTION_WIDTH,
          maxWidth: 'calc(100vw - 24px)',
          padding: 14,
          borderRadius: 14,
          background: gw.surface,
          border: `1px solid ${gw.goldRule}`,
          boxShadow: gw.shadow,
          color: gw.text,
          fontSize: 14,
          lineHeight: 1.5,
          pointerEvents: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <span>
          {box
            ? step.text
            : (step.missing ??
              t(
                'This is not on your screen right now. Carry on for the rest.',
              ))}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ flex: 1, color: gw.muted, fontSize: 12.5 }}>
            {count > 1 &&
              t('{{number}} of {{count}}', { number: index + 1, count })}
          </span>
          {(next || isDemo) && (
            <GuideButton kind="quiet" onClick={() => stop()}>
              <Trans>Stop</Trans>
            </GuideButton>
          )}
          <GuideButton
            kind={isTask && box ? 'plain' : 'gold'}
            onClick={() => {
              if (isDemo && (isTask || !box)) {
                stop('read');
                return;
              }
              closePopUpOf(step, next);
              moveOn('read');
            }}
          >
            {isTask && box && (next || isDemo) ? (
              <Trans>Skip</Trans>
            ) : !next && !isDemo ? (
              <Trans>Done</Trans>
            ) : (
              <Trans>Next</Trans>
            )}
          </GuideButton>
        </div>
      </div>
    </div>
  );
}

/** Below the target, or above it, or over it when it fills the screen. */
function captionPlace(box: Box | null) {
  const margin = 12;
  if (!box) {
    return {
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
    };
  }
  const width = Math.min(CAPTION_WIDTH, window.innerWidth - margin * 2);
  const left = Math.max(
    margin,
    Math.min(
      box.left + box.width / 2 - width / 2,
      window.innerWidth - width - margin,
    ),
  );
  const bottom = box.top + box.height;
  if (window.innerHeight - bottom > CAPTION_ROOM) {
    return { top: bottom + 18, left };
  }
  if (box.top > CAPTION_ROOM) {
    return { bottom: window.innerHeight - box.top + 18, left };
  }
  return { bottom: 24, left };
}
