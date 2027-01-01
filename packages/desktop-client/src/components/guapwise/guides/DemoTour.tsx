import { useEffect, useEffectEvent, useState } from 'react';
import type { ReactNode } from 'react';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { createPortal } from 'react-dom';
import { Trans, useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';

import { closeBudget } from '#budgetfiles/budgetfilesSlice';
import { useIsDemo } from '#components/guapwise/demo';
import { useForecast } from '#components/guapwise/forecast/forecastStore';
import { PhoneIcon } from '#components/guapwise/phone/icons';
import { gw } from '#components/guapwise/tokens';
import { useUnassigned } from '#components/guapwise/useUnassigned';
import { useFormat } from '#hooks/useFormat';
import { useNotes } from '#hooks/useNotes';
import { useQuery } from '#hooks/useQuery';
import { closeModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import {
  DEMO_STEPS,
  demoStepsDone,
  isDemoTask,
  nextDemoStep,
} from './demoTour';
import type { DemoStepId, DemoTaskId } from './demoTour';
import {
  finishDemoStep,
  getDemoTour,
  skipDemoStep,
  updateDemoTour,
  useDemoTour,
} from './demoTourStore';
import { ProgressRing, Shell } from './FirstMonthCard';
import { GuideButton } from './GuideButton';
import type { GuideId } from './guideIds';
import {
  openGuide,
  startShowMe,
  stopShowMe,
  useGuideStore,
} from './guideStore';
import { GUIDE_TARGETS } from './showMe';

/** How often it looks whether a pop-up is gone, and how often it has to be. */
const LOOK_MS = 250;
const QUIET_LOOKS = 4;

/**
 * The guide of the demo: a word of welcome, then one thing to try after the
 * other. Mounted once, next to the screens.
 */
export function DemoTour() {
  return useIsDemo() ? <Keeper /> : null;
}

function Keeper() {
  const dispatch = useDispatch();
  const { start, done, skipped, isGuided, lesson, dialog } = useDemoTour();
  const { isNarrowWidth } = useResponsive();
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
  const next = nextDemoStep(done, skipped);
  const takeNote = useEffectEvent(() => {
    const ids = DEMO_STEPS.filter(id => newlyDone.split(',').includes(id));
    // The step they were on: now it can say why that matters
    const isTheirs = isGuided && next !== null && ids.includes(next);
    if (isTheirs && isDemoTask(next)) {
      if (show) stopShowMe({ isPhone: isNarrowWidth, how: 'used' });
      // On a phone the category that gave the money is still open: make room
      if (next === 'move') dispatch(closeModal());
      updateDemoTour({ lesson: next });
    }
    ids.forEach(finishDemoStep);
  });
  useEffect(() => {
    if (newlyDone) takeNote();
  }, [newlyDone]);

  // Stopped halfway: they look around by themselves. Read or skipped: on to
  // the next one.
  const takeEnd = useEffectEvent(() => {
    const id = DEMO_STEPS.find(step => ended?.id === `demo-${step}`);
    if (!ended || !id) return;
    if (ended.how === 'stopped') {
      updateDemoTour({ isGuided: false });
      return;
    }
    if (ended.how === 'used' && isDemoTask(id)) return;
    if (isDemoTask(id)) {
      skipDemoStep(id);
    } else {
      finishDemoStep(id);
    }
    dispatch(closeModal());
    document
      .querySelector('[role="dialog"]')
      ?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
    if (isGuided) goOn();
  });
  useEffect(() => {
    if (ended && ended !== endedBefore) takeEnd();
  }, [ended, endedBefore]);

  // They closed what the step was about without doing it, such as the form
  // of a payment: point at it again once nothing is open any more
  const lookAgain = useEffectEvent(() => {
    if (pathname === '/budget') {
      goOn();
    } else {
      // Gone to another screen: they look around by themselves
      updateDemoTour({ isGuided: false });
    }
  });
  const isLeftOpen = isGuided && !show && !dialog && !lesson && isLoaded;
  useEffect(() => {
    if (!isLeftOpen) return;
    let quiet = 0;
    const timer = setInterval(() => {
      quiet = document.querySelector('[role="dialog"]') ? 0 : quiet + 1;
      if (quiet === QUIET_LOOKS) lookAgain();
    }, LOOK_MS);
    return () => clearInterval(timer);
  }, [isLeftOpen, next]);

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
              onClick={() => {
                updateDemoTour({ dialog: null, isGuided: true });
                goOn();
              }}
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
          So you cannot break anything. The idea: all the money you have gets a
          purpose before you spend it. Six small steps show you how.
        </Trans>
      </Words>
    );
  }
  if (dialog === 'end') {
    return <End />;
  }
  return lesson ? <Lesson key={lesson} id={lesson} /> : null;
}

/** Shows the next thing to try, or the last words after all of them. */
function goOn() {
  const { done, skipped } = getDemoTour();
  const next = nextDemoStep(done, skipped);
  if (next) {
    startShowMe(`demo-${next}`);
  } else {
    updateDemoTour({ dialog: 'end', isGuided: false });
  }
}

/**
 * Right after something was done: what it was good for. It leaves the screen
 * as it is, so what changed is there to see.
 */
function Lesson({ id }: { id: DemoTaskId }) {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const texts: Record<DemoTaskId, { title: string; text: string }> = {
    place: {
      title: t('Unassigned is zero'),
      text: t(
        'That is zero-based budgeting: nothing is left without a purpose. New pay gets its place once it is there, never before.',
      ),
    },
    buy: {
      title: t('It came out of its own category'),
      text: t(
        'So before you buy, look at the category, not at your bank balance. The rest in the bank already has a purpose.',
      ),
    },
    move: {
      title: t('A budget may change'),
      text: t(
        'You still have the same money, in other places. Spent too much somewhere? Cover it like this, and carry on.',
      ),
    },
  };
  const number = DEMO_STEPS.indexOf(id) + 1;

  // On a phone the list was scrolled down to the category
  useEffect(() => {
    if (id === 'place') {
      document
        .querySelector(GUIDE_TARGETS.unassigned)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [id]);

  return createPortal(
    <section
      aria-label={t('What this was')}
      aria-live="polite"
      data-testid="demo-lesson"
      data-react-aria-top-layer="true"
      style={{
        position: 'fixed',
        zIndex: 200_000,
        left: '50%',
        bottom: isNarrowWidth ? 'calc(84px + env(safe-area-inset-bottom))' : 28,
        transform: 'translateX(-50%)',
        boxSizing: 'border-box',
        width: 440,
        maxWidth: 'calc(100vw - 24px)',
        padding: 18,
        borderRadius: 20,
        background: gw.surface,
        border: `1px solid ${gw.goldRule}`,
        boxShadow: gw.shadow,
        color: gw.text,
        fontFamily: gw.font,
        fontSize: 14.5,
        lineHeight: 1.5,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          fontSize: 17,
          fontWeight: 700,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            flexShrink: 0,
            display: 'grid',
            placeItems: 'center',
            width: 24,
            height: 24,
            borderRadius: 999,
            background: gw.green,
            color: gw.onGreen,
          }}
        >
          <PhoneIcon name="check" size={16} />
        </span>
        {texts[id].title}
      </div>
      <p style={{ margin: '8px 0 14px', color: gw.muted }}>{texts[id].text}</p>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ flex: 1, color: gw.muted, fontSize: 12.5 }}>
          {t('{{number}} of {{count}}', { number, count: DEMO_STEPS.length })}
        </span>
        <GuideButton
          kind="quiet"
          onClick={() => updateDemoTour({ lesson: null, isGuided: false })}
        >
          <Trans>Stop</Trans>
        </GuideButton>
        <GuideButton
          kind="gold"
          onClick={() => {
            updateDemoTour({ lesson: null });
            goOn();
          }}
        >
          <Trans>Next</Trans>
        </GuideButton>
      </div>
    </section>,
    document.body,
  );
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
      <ul style={{ margin: '0 0 12px', padding: '0 0 0 18px' }}>
        <li>
          <Trans>
            Money you have gets a purpose, until Unassigned is zero.
          </Trans>
        </li>
        <li>
          <Trans>Big costs come in small parts, a little each month.</Trans>
        </li>
        <li>
          <Trans>Look at the category before you buy.</Trans>
        </li>
        <li>
          <Trans>Plans change? Move the money.</Trans>
        </li>
      </ul>
      <Trans>
        Your own is free, and a guide walks you through the first month. Or read
        what else it can do:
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
    later: {
      title: t('Make a big cost small'),
      line: t('A little each month, and it is there on time.'),
    },
    buy: {
      title: t('Buy something'),
      line: t('It comes out of its own category.'),
    },
    move: {
      title: t('Change your mind'),
      line: t('Money can always move to another category.'),
    },
    ahead: {
      title: t('Look ahead'),
      line: t('Your bills and your pay on one calendar.'),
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
                updateDemoTour({ isGuided: true, lesson: null });
                goOn();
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
