import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { Trans, useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';

import { closeBudget } from '#budgetfiles/budgetfilesSlice';
import { useIsDemo } from '#components/guapwise/demo';
import { useForecast } from '#components/guapwise/forecast/forecastStore';
import { gw } from '#components/guapwise/tokens';
import { useUnassigned } from '#components/guapwise/useUnassigned';
import { useFormat } from '#hooks/useFormat';
import { useNotes } from '#hooks/useNotes';
import { useQuery } from '#hooks/useQuery';
import { closeModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import { DEMO_STEPS, demoStepsDone, nextDemoStep } from './demoTour';
import type { DemoStepId } from './demoTour';
import { skipDemoStep, updateDemoTour, useDemoTour } from './demoTourStore';
import { ProgressRing, Shell } from './FirstMonthCard';
import { GuideButton } from './GuideButton';
import type { GuideId } from './guideIds';
import { openGuide, startShowMe, useGuideStore } from './guideStore';

/** Between something being done and the next thing pointing itself out. */
const BREATH_MS = 700;

/**
 * The guide of the demo: a word of welcome, then one thing to try after the
 * other. Mounted once, next to the screens.
 */
export function DemoTour() {
  return useIsDemo() ? <Keeper /> : null;
}

function Keeper() {
  const dispatch = useDispatch();
  const { start, done, skipped, isGuided, dialog } = useDemoTour();
  const { show, ended } = useGuideStore();
  // Left over from before this demo opened
  const [endedBefore] = useState(ended);
  const { pathname, search } = useLocation();
  const isForecast = useForecast().status.active;
  const unassigned = useUnassigned();
  const moves = useNotes(`budget-moves-${monthUtils.currentMonth()}`);
  const { data: payments } = useQuery<{ count: number }>(
    () => q('transactions').select([{ count: { $count: '$id' } }]),
    [],
  );
  const count = payments?.[0]?.count;
  const now =
    unassigned == null || count == null
      ? null
      : {
          unassigned,
          payments: count,
          moves: (moves ?? '').split('\n').filter(line => line.trim()).length,
        };

  const remember = useEffectEvent(() => {
    if (now) updateDemoTour({ start: now });
  });
  const isLoaded = now != null;
  useEffect(() => {
    if (isLoaded && !start) remember();
  }, [isLoaded, start]);

  const newlyDone =
    start && now
      ? demoStepsDone(start, now, {
          isForecast,
          pathname,
          tab: new URLSearchParams(search).get('tab'),
        })
          .filter(id => !done.includes(id))
          .join(',')
      : '';
  useEffect(() => {
    if (newlyDone) {
      updateDemoTour({
        done: DEMO_STEPS.filter(
          id => done.includes(id) || newlyDone.split(',').includes(id),
        ),
      });
    }
  }, [newlyDone, done]);

  // On a phone the category that gave the money is still open: make room
  const hasMoved = done.includes('move');
  const makeRoom = useEffectEvent(() => {
    if (isGuided) dispatch(closeModal());
  });
  useEffect(() => {
    if (hasMoved) makeRoom();
  }, [hasMoved]);

  // Stopped halfway: they look around by themselves. Read to the end without
  // doing it: on to the next one.
  const closePopUps = useEffectEvent(() => {
    dispatch(closeModal());
    document
      .querySelector('[role="dialog"]')
      ?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
  });
  useEffect(() => {
    if (ended === endedBefore || !ended?.id.startsWith('demo-')) return;
    const id = DEMO_STEPS.find(step => ended.id === `demo-${step}`);
    if (ended.how === 'stopped') {
      updateDemoTour({ isGuided: false });
    } else if (ended.how === 'read' && id) {
      closePopUps();
      skipDemoStep(id);
    }
  }, [ended, endedBefore]);

  const next = nextDemoStep(done, skipped);
  // The first one is often done in two goes, so it comes back for the rest
  const turn = next === 'place' ? `place ${unassigned}` : (next ?? 'end');
  const lastTurn = useRef<string | null>(null);
  const isWaiting = isGuided && !show && !dialog && isLoaded;

  const takeTurn = useEffectEvent(() => {
    if (lastTurn.current === turn) return true;
    // After a step, whatever is open now is still being used
    if (lastTurn.current && document.querySelector('[role="dialog"]')) {
      return false;
    }
    lastTurn.current = turn;
    if (next) {
      startShowMe(`demo-${next}`);
    } else {
      updateDemoTour({ dialog: 'end', isGuided: false });
    }
    return true;
  });
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setInterval(() => {
      if (takeTurn()) clearInterval(timer);
    }, BREATH_MS);
    return () => clearInterval(timer);
  }, [isWaiting, turn]);

  if (dialog === 'welcome' && isLoaded) {
    return (
      <Words
        title={<Trans>This budget is made up</Trans>}
        onClose={() => updateDemoTour({ dialog: null })}
        buttons={
          <>
            <GuideButton
              kind="gold"
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- the one thing to do in a dialog that just opened
              autoFocus
              onClick={() => updateDemoTour({ dialog: null, isGuided: true })}
            >
              <Trans>Show me</Trans>
            </GuideButton>
            <GuideButton
              kind="quiet"
              onClick={() => updateDemoTour({ dialog: null })}
            >
              <Trans>Let me look around</Trans>
            </GuideButton>
          </>
        }
      >
        <Trans>
          So you cannot break anything. Five small things to try, and you know
          how it works.
        </Trans>
      </Words>
    );
  }
  if (dialog === 'end') {
    return <End />;
  }
  return null;
}

function End() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const close = () => updateDemoTour({ dialog: null });
  const more: Array<[GuideId, string]> = [
    ['connect-ai', t('Ask your own AI')],
    ['bring-transactions', t('Link your bank')],
    ['pay-in-n', t('Pay in 3 or 4')],
    ['switching', t('Come from another app')],
  ];
  return (
    <Words
      title={<Trans>That is how GuapWise works</Trans>}
      onClose={close}
      buttons={
        <>
          <GuideButton
            kind="gold"
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- the one thing to do in a dialog that just opened
            autoFocus
            onClick={() => {
              close();
              void dispatch(closeBudget());
            }}
          >
            <Trans>Start my own</Trans>
          </GuideButton>
          <GuideButton kind="quiet" onClick={close}>
            <Trans>Keep looking around</Trans>
          </GuideButton>
        </>
      }
    >
      <Trans>
        Ready for your own? It is free, and a guide walks you through the first
        month. Or read what else it can do:
      </Trans>
      <span
        style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 14 }}
      >
        {more.map(([id, label]) => (
          <GuideButton
            key={id}
            onClick={() => {
              close();
              openGuide(id);
            }}
          >
            {label}
          </GuideButton>
        ))}
      </span>
    </Words>
  );
}

/** A few words in the middle of the screen, over the budget. */
function Words({
  title,
  children,
  buttons,
  onClose,
}: {
  title: ReactNode;
  children: ReactNode;
  buttons: ReactNode;
  onClose: () => void;
}) {
  return (
    <ModalOverlay
      isOpen
      isDismissable
      onOpenChange={isOpen => {
        if (!isOpen) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 3000,
        display: 'grid',
        placeItems: 'center',
        padding: 16,
        background: gw.backdrop,
      }}
    >
      <Modal>
        <Dialog
          data-testid="demo-words"
          style={{
            boxSizing: 'border-box',
            width: 400,
            maxWidth: 'calc(100vw - 32px)',
            padding: 26,
            borderRadius: 24,
            background: gw.surface,
            boxShadow: gw.shadow,
            color: gw.text,
            fontFamily: gw.font,
            fontSize: 15,
            lineHeight: 1.5,
            outline: 'none',
          }}
        >
          <Heading
            slot="title"
            style={{ margin: 0, fontSize: 22, lineHeight: 1.25 }}
          >
            {title}
          </Heading>
          <div style={{ marginTop: 8, color: gw.muted }}>{children}</div>
          <div
            style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 22 }}
          >
            {buttons}
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

/** The demo's next thing to try, above its budget, and the way out of it. */
export function DemoCard() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const isDemo = useIsDemo();
  const { isNarrowWidth } = useResponsive();
  const { done, skipped } = useDemoTour();
  const format = useFormat();
  const unassigned = useUnassigned();

  if (!isDemo) return null;

  const texts: Record<DemoStepId, { title: string; line: string }> = {
    place: {
      title:
        unassigned != null && unassigned > 0
          ? t('Give the last {{amount}} a purpose', {
              amount: format(unassigned, 'financial'),
            })
          : t('Give all the money a purpose'),
      line: t('Unassigned should say zero.'),
    },
    buy: {
      title: t('Buy something'),
      line: t('It comes out of its own category.'),
    },
    move: {
      title: t('Change your mind'),
      line: t('Money can always move to another category.'),
    },
    ahead: isNarrowWidth
      ? {
          title: t('Look ahead'),
          line: t('Your bills and your pay on one calendar.'),
        }
      : {
          title: t('Try out next month'),
          line: t('On a copy, so the budget stays as it is.'),
        },
    insights: {
      title: t('See where it went'),
      line: t('One chart for each question.'),
    },
  };
  const next = nextDemoStep(done, skipped);

  return (
    <Shell label={t('Demo')}>
      <ProgressRing done={done.length} total={DEMO_STEPS.length} />
      <div style={{ flex: '1 1 180px', minWidth: 0 }}>
        <div style={{ fontSize: 16, fontWeight: 700 }}>
          {next ? texts[next].title : t('You have seen the main things')}
        </div>
        <div style={{ color: gw.muted }}>
          {next
            ? texts[next].line
            : t('This budget is made up. Ready for your own?')}
        </div>
      </div>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 6,
          ...(isNarrowWidth && { width: '100%' }),
        }}
      >
        {next && (
          <>
            <GuideButton
              kind="gold"
              onClick={() => {
                updateDemoTour({ isGuided: true });
                startShowMe(`demo-${next}`);
              }}
            >
              <Trans>Show me</Trans>
            </GuideButton>
            <GuideButton kind="quiet" onClick={() => skipDemoStep(next)}>
              <Trans>Skip</Trans>
            </GuideButton>
          </>
        )}
        <GuideButton
          kind={next ? 'plain' : 'gold'}
          onClick={() => void dispatch(closeBudget())}
        >
          <Trans>Start my own</Trans>
        </GuideButton>
      </div>
    </Shell>
  );
}
