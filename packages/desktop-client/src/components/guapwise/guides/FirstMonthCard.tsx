import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { css } from '@emotion/css';

import { GwPopover } from '#components/guapwise/GwPopover';
import { gw } from '#components/guapwise/tokens';
import { useNavigate } from '#hooks/useNavigate';

import { FIRST_MONTH_PATHS } from './firstMonth';
import type { FirstMonthProgress, FirstMonthStepId } from './firstMonth';
import { GuideButton } from './GuideButton';
import { openGuide, startShowMe } from './guideStore';
import { useFirstMonth } from './useFirstMonth';
import { useFirstMonthTexts } from './useFirstMonthTexts';

/** Whether the card shows something to act on now, so other offers can wait. */
export function useIsFirstMonthBusy() {
  const { state, progress, isForecast } = useFirstMonth();
  if (!state || state.isHidden || state.isFinished || isForecast) return false;
  return !progress || !progress.current || progress.daysUntil === 0;
}

/**
 * The guided first month on Budget: first the question where you start from,
 * then one step at a time. It never covers the budget, and one press puts it
 * away.
 */
export function FirstMonthCard({
  isInGuides = false,
}: {
  /** On the Guides page it shows even when it is put away on Budget. */
  isInGuides?: boolean;
}) {
  const { state, progress, isForecast } = useFirstMonth();

  if (isInGuides) {
    return !state || !progress || state.isFinished ? (
      <PathChoice isInGuides />
    ) : (
      <Overview progress={progress} />
    );
  }
  if (!state || state.isHidden || state.isFinished || isForecast) {
    return null;
  }
  if (!progress) {
    return <PathChoice />;
  }
  if (!progress.current) {
    return <WellDone />;
  }
  return <CurrentStep progress={progress} />;
}

function Shell({
  children,
  isSlim = false,
  label,
}: {
  children: ReactNode;
  isSlim?: boolean;
  label: string;
}) {
  const { isNarrowWidth } = useResponsive();
  return (
    <section
      aria-label={label}
      data-testid="first-month"
      style={{
        boxSizing: 'border-box',
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: isSlim ? 10 : 14,
        margin: isNarrowWidth ? '10px 0' : 0,
        padding: isSlim ? '6px 8px 6px 14px' : '14px 16px',
        borderRadius: isSlim ? 10 : 14,
        background: gw.surface,
        border: `1px solid ${isSlim ? gw.line : gw.goldRule}`,
        color: gw.text,
        fontFamily: gw.font,
        fontSize: 14,
        lineHeight: 1.45,
      }}
    >
      {children}
    </section>
  );
}

function PathChoice({ isInGuides = false }: { isInGuides?: boolean }) {
  const { t } = useTranslation();
  const { choose, update } = useFirstMonth();
  const { paths } = useFirstMonthTexts();
  return (
    <Shell label={t('Guided first month')}>
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <div style={{ fontSize: 16, fontWeight: 700 }}>
          {isInGuides ? (
            <Trans>Your first month, step by step</Trans>
          ) : (
            <Trans>New here? Start with small steps</Trans>
          )}
        </div>
        <div style={{ color: gw.muted }}>
          <Trans>
            One small step at a time, over your first month. You do not have to
            get it right. Where do you start from?
          </Trans>
        </div>
      </div>
      <div
        style={{
          flex: '2 1 480px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        {FIRST_MONTH_PATHS.map(path => (
          <button
            key={path}
            type="button"
            onClick={() => choose(path)}
            className={css({
              flex: '1 1 150px',
              padding: '10px 12px',
              borderRadius: 10,
              border: `1px solid ${gw.line}`,
              background: gw.surfaceRaised,
              color: gw.text,
              font: 'inherit',
              textAlign: 'left',
              cursor: 'pointer',
              '&:hover': { borderColor: gw.gold },
            })}
          >
            <div style={{ fontWeight: 600 }}>{paths[path].title}</div>
            <div style={{ color: gw.muted, fontSize: 13 }}>
              {paths[path].line}
            </div>
          </button>
        ))}
      </div>
      {!isInGuides && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          <GuideButton onClick={() => startShowMe('tour')}>
            <Trans>Just show me around</Trans>
          </GuideButton>
          <GuideButton kind="quiet" onClick={() => update({ isHidden: true })}>
            <Trans>Not now</Trans>
          </GuideButton>
        </div>
      )}
    </Shell>
  );
}

function CurrentStep({ progress }: { progress: FirstMonthProgress }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { skip, update } = useFirstMonth();
  const { steps: texts } = useFirstMonthTexts();
  const [isEarly, setIsEarly] = useState(false);
  const step = progress.current;
  if (!step) {
    return null;
  }
  const text = texts[step.id];

  // Nothing to do yet: one quiet line until its day comes
  if (progress.daysUntil > 0 && !isEarly) {
    return (
      <Shell label={t('Guided first month')} isSlim>
        <span style={{ flex: '1 1 240px', minWidth: 0, color: gw.muted }}>
          {progress.daysUntil === 1
            ? t('Well done, that is it for today. Tomorrow: {{title}}', {
                title: text.title,
              })
            : t(
                'Well done, that is it for now. In {{number}} days: {{title}}',
                { number: progress.daysUntil, title: text.title },
              )}
        </span>
        <div style={{ display: 'flex', flexWrap: 'wrap' }}>
          <GuideButton kind="quiet" onClick={() => setIsEarly(true)}>
            <Trans>Do it now</Trans>
          </GuideButton>
          <AllSteps progress={progress} />
          <GuideButton kind="quiet" onClick={() => update({ isHidden: true })}>
            <Trans>Hide</Trans>
          </GuideButton>
        </div>
      </Shell>
    );
  }

  return (
    <Shell label={t('Guided first month')}>
      <ProgressRing done={progress.doneCount} total={progress.steps.length} />
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <div style={{ color: gw.gold, fontSize: 12.5, fontWeight: 600 }}>
          {t('{{when}} · {{done}} of {{total}} done', {
            when: text.when,
            done: progress.doneCount,
            total: progress.steps.length,
          })}
        </div>
        <div style={{ fontSize: 16, fontWeight: 700 }}>{text.title}</div>
        <div style={{ color: gw.muted }}>{text.line}</div>
      </div>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 4,
        }}
      >
        <GuideButton
          kind="gold"
          onClick={() => {
            openGuide(step.guide);
            if (step.id === 'insights') {
              void navigate('/reports');
            }
          }}
        >
          <Trans>Show me how</Trans>
        </GuideButton>
        <GuideButton kind="quiet" onClick={() => skip(step.id)}>
          <Trans>Skip</Trans>
        </GuideButton>
        <AllSteps progress={progress} />
        <GuideButton kind="quiet" onClick={() => update({ isHidden: true })}>
          <Trans>Hide</Trans>
        </GuideButton>
      </div>
    </Shell>
  );
}

function WellDone() {
  const { t } = useTranslation();
  const { update } = useFirstMonth();
  return (
    <Shell label={t('Guided first month')}>
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <div style={{ fontSize: 16, fontWeight: 700 }}>
          <Trans>Well done. You now run your own plan.</Trans>
        </div>
        <div style={{ color: gw.muted }}>
          <Trans>
            Curious what else there is? Try the forecast, track what you pay in
            3 or 4, or hide the amounts when someone looks over your shoulder.
          </Trans>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        <GuideButton onClick={() => openGuide('forecast')}>
          <Trans>Forecast</Trans>
        </GuideButton>
        <GuideButton onClick={() => openGuide('pay-in-n')}>
          <Trans>Pay in 3 or 4</Trans>
        </GuideButton>
        <GuideButton kind="gold" onClick={() => update({ isFinished: true })}>
          <Trans>Finish</Trans>
        </GuideButton>
      </div>
    </Shell>
  );
}

function AllSteps({ progress }: { progress: FirstMonthProgress }) {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  return (
    <span ref={triggerRef}>
      <GuideButton
        kind="quiet"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(true)}
      >
        <Trans>All steps</Trans>
      </GuideButton>
      <GwPopover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="bottom end"
        width={330}
        maxHeight={420}
      >
        <StepList progress={progress} onOpen={() => setIsOpen(false)} />
      </GwPopover>
    </span>
  );
}

/** Every step with its tick; a press opens the guide that goes with it. */
function StepList({
  progress,
  onOpen,
}: {
  progress: FirstMonthProgress;
  onOpen?: () => void;
}) {
  const { t } = useTranslation();
  const { steps: texts } = useFirstMonthTexts();
  const { state, update } = useFirstMonth();

  function toggle(id: FirstMonthStepId, isDone: boolean) {
    const done = state?.done ?? [];
    update({ done: isDone ? done.filter(each => each !== id) : [...done, id] });
  }

  return (
    <ul
      style={{
        listStyle: 'none',
        margin: 0,
        padding: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
      }}
    >
      {progress.steps.map(step => (
        <li
          key={step.id}
          style={{ display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <button
            type="button"
            role="checkbox"
            aria-checked={step.isDone}
            aria-label={
              step.isDone
                ? t('Mark {{title}} as not done', {
                    title: texts[step.id].title,
                  })
                : t('Mark {{title}} as done', { title: texts[step.id].title })
            }
            onClick={() => toggle(step.id, step.isDone)}
            className={css({
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
              width: 22,
              height: 22,
              padding: 0,
              borderRadius: 999,
              border: `1.5px solid ${step.isDone ? gw.green : gw.tileHover}`,
              background: step.isDone ? gw.green : 'transparent',
              color: gw.onGreen,
              cursor: 'pointer',
              '&:hover': { borderColor: gw.green },
            })}
          >
            {step.isDone && <TickIcon />}
          </button>
          <button
            type="button"
            onClick={() => {
              openGuide(step.guide);
              onOpen?.();
            }}
            className={css({
              flex: 1,
              minWidth: 0,
              display: 'flex',
              justifyContent: 'space-between',
              gap: 10,
              padding: '7px 8px',
              borderRadius: 8,
              border: 0,
              background:
                progress.current?.id === step.id ? gw.goldSoft : 'transparent',
              color: step.isDone || step.isSkipped ? gw.muted : gw.text,
              font: 'inherit',
              fontSize: 13.5,
              textAlign: 'left',
              cursor: 'pointer',
              '&:hover': { background: gw.tile },
            })}
          >
            <span>{texts[step.id].title}</span>
            <span style={{ color: gw.muted, flexShrink: 0, fontSize: 12.5 }}>
              {step.isSkipped && !step.isDone
                ? t('Skipped')
                : texts[step.id].when}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The whole guided month, on the Guides page. */
function Overview({ progress }: { progress: FirstMonthProgress }) {
  const { state, update, restart } = useFirstMonth();
  const { t } = useTranslation();
  const { paths } = useFirstMonthTexts();
  return (
    <section
      aria-label={t('Guided first month')}
      data-testid="first-month"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        padding: '14px 16px',
        borderRadius: 14,
        background: gw.surface,
        border: `1px solid ${gw.goldRule}`,
        fontSize: 14,
        lineHeight: 1.45,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <ProgressRing done={progress.doneCount} total={progress.steps.length} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>
            <Trans>Your first month, step by step</Trans>
          </div>
          <div style={{ color: gw.muted }}>
            {t('{{done}} of {{total}} done', {
              done: progress.doneCount,
              total: progress.steps.length,
            })}
            {state?.path && ` · ${paths[state.path].title}`}
          </div>
        </div>
      </div>
      <StepList progress={progress} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <GuideButton onClick={() => update({ isHidden: !state?.isHidden })}>
          {state?.isHidden ? (
            <Trans>Show it on Budget</Trans>
          ) : (
            <Trans>Hide it on Budget</Trans>
          )}
        </GuideButton>
        <GuideButton kind="quiet" onClick={restart}>
          <Trans>Start again</Trans>
        </GuideButton>
      </div>
    </section>
  );
}

function ProgressRing({ done, total }: { done: number; total: number }) {
  const radius = 16;
  const around = 2 * Math.PI * radius;
  const share = total === 0 ? 0 : done / total;
  return (
    <svg
      width="42"
      height="42"
      viewBox="0 0 42 42"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <circle
        cx="21"
        cy="21"
        r={radius}
        fill="none"
        stroke={gw.tile}
        strokeWidth="5"
      />
      {share > 0 && (
        <circle
          cx="21"
          cy="21"
          r={radius}
          fill="none"
          stroke={gw.gold}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={`${share * around} ${around}`}
          transform="rotate(-90 21 21)"
        />
      )}
    </svg>
  );
}

function TickIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
      <path
        d="M2 6.5l2.6 2.6L10 3.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
      />
    </svg>
  );
}
