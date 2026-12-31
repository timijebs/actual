import { useEffect, useEffectEvent, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Trans, useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { SvgBookReference } from '@actual-app/components/icons/v1';
import { countryOfCurrency } from '@actual-app/core/shared/guapwise-country';
import { css } from '@emotion/css';

import { gw, scrollAreaClass } from '#components/guapwise/tokens';
import { MOBILE_NAV_SPACE } from '#components/mobile/MobileNavTabs';
import { useNavigate } from '#hooks/useNavigate';
import { useSyncedPref } from '#hooks/useSyncedPref';

import { GuideButton } from './GuideButton';
import { GUIDE_LEVELS, nextGuide } from './guideIds';
import type { GuideId } from './guideIds';
import {
  closeGuide,
  moveGuide,
  openGuide,
  setGuideSmall,
  startShowMe,
  useGuideStore,
} from './guideStore';
import { GuideCountry } from './GuideText';
import { useShowMeSteps } from './showMe';
import { GUIDE_BODIES, useGuideInfo, useLevelInfo } from './useGuides';
import { useGuidesRead } from './useGuidesRead';

/**
 * The open guide, in a card that floats beside your work: it stays while you
 * change screens or open pop-ups, so the steps can be followed as you read.
 */
export function GuidePanel() {
  const { openId, isSmall, show } = useGuideStore();
  if (!openId || show) {
    return null;
  }
  return createPortal(
    isSmall ? <SmallGuide id={openId} /> : <Reader key={openId} id={openId} />,
    document.body,
  );
}

/** The gap to the window's edges. */
const EDGE = 18;

const iconButton = css({
  display: 'grid',
  placeItems: 'center',
  flexShrink: 0,
  width: 30,
  height: 30,
  padding: 0,
  borderRadius: 8,
  border: 0,
  background: 'transparent',
  color: gw.muted,
  cursor: 'pointer',
  '&:hover': { background: gw.tile, color: gw.text },
});

function Reader({ id }: { id: GuideId }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isNarrowWidth } = useResponsive();
  const info = useGuideInfo();
  const levels = useLevelInfo();
  const scripts = useShowMeSteps(isNarrowWidth);
  const { markRead } = useGuidesRead();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const { spot } = useGuideStore();
  const [currency] = useSyncedPref('defaultCurrencyCode');

  const Body = GUIDE_BODIES[id];
  const next = nextGuide(id);
  const level = GUIDE_LEVELS.find(each =>
    each.guides.some(guide => guide === id),
  );

  const onOpen = useEffectEvent(() => {
    markRead(id);
    titleRef.current?.focus({ preventScroll: true });
  });
  useEffect(() => onOpen(), []);

  /** Dragging the top moves the card off what you want to see. */
  function onDragStart(event: ReactPointerEvent<HTMLElement>) {
    const card = cardRef.current?.getBoundingClientRect();
    if (
      isNarrowWidth ||
      !card ||
      event.button !== 0 ||
      (event.target instanceof Element && event.target.closest('button'))
    ) {
      return;
    }
    event.preventDefault();
    const grabX = event.clientX - card.right;
    const grabY = event.clientY - card.bottom;
    const clamp = (value: number, most: number) =>
      Math.max(0, Math.min(value, Math.max(0, most)));
    const onMove = (move: PointerEvent) =>
      moveGuide({
        right: clamp(
          window.innerWidth - (move.clientX - grabX),
          window.innerWidth - card.width,
        ),
        bottom: clamp(
          window.innerHeight - (move.clientY - grabY),
          window.innerHeight - card.height,
        ),
      });
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  return (
    <section
      ref={cardRef}
      role="dialog"
      aria-label={info[id].title}
      // Pop-ups and windows treat a click here as a click inside them
      data-react-aria-top-layer="true"
      data-testid="guide-reader"
      onKeyDown={event => {
        if (event.key === 'Escape') {
          closeGuide();
        }
      }}
      style={{
        position: 'fixed',
        zIndex: 3500,
        ...(isNarrowWidth
          ? {
              left: 0,
              right: 0,
              bottom: 0,
              maxHeight: '78dvh',
              borderRadius: '18px 18px 0 0',
              paddingBottom: 'env(safe-area-inset-bottom)',
            }
          : {
              right: spot?.right ?? EDGE,
              bottom: spot?.bottom ?? EDGE,
              width: 390,
              // Leaves the top of the screen free: the amounts of a new
              // transaction and the details of a picked category are there.
              maxHeight: 'clamp(300px, calc(100dvh - 330px), 560px)',
              borderRadius: 16,
            }),
        display: 'flex',
        flexDirection: 'column',
        background: gw.surface,
        border: `1px solid ${gw.goldRule}`,
        boxShadow: gw.shadow,
        color: gw.text,
        fontFamily: gw.font,
      }}
    >
      <header
        onPointerDown={onDragStart}
        style={{
          cursor: isNarrowWidth ? undefined : 'grab',
          touchAction: isNarrowWidth ? undefined : 'none',
          display: 'flex',
          alignItems: 'flex-start',
          gap: 4,
          padding: '14px 10px 10px 18px',
          borderBottom: `1px solid ${gw.line}`,
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <button
            type="button"
            onClick={() => {
              if (isNarrowWidth) {
                closeGuide();
              }
              void navigate('/guides');
            }}
            className={css({
              padding: 0,
              border: 0,
              background: 'none',
              font: 'inherit',
              fontSize: 12,
              fontWeight: 600,
              color: gw.muted,
              cursor: 'pointer',
              '&:hover': { color: gw.text },
            })}
          >
            <Trans>All guides</Trans>
            {level && ` / ${levels[level.id].title}`}
          </button>
          <h2
            ref={titleRef}
            tabIndex={-1}
            style={{
              margin: '3px 0 0',
              fontSize: 18,
              lineHeight: 1.3,
              fontWeight: 700,
              outline: 'none',
            }}
          >
            {info[id].title}
          </h2>
        </div>
        <button
          type="button"
          className={iconButton}
          aria-label={t('Make small')}
          title={t('Make small')}
          onClick={() => setGuideSmall(true)}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M1 9h10" stroke="currentColor" strokeWidth="2" />
          </svg>
        </button>
        <button
          type="button"
          className={iconButton}
          aria-label={t('Close guide')}
          title={t('Close')}
          onClick={closeGuide}
        >
          <CrossIcon />
        </button>
      </header>
      <div
        className={scrollAreaClass}
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: '16px 18px 18px',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          fontSize: 14.5,
          lineHeight: 1.55,
        }}
      >
        <GuideCountry value={countryOfCurrency(currency)}>
          <Body />
        </GuideCountry>
      </div>
      <footer
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '10px 14px',
          borderTop: `1px solid ${gw.line}`,
        }}
      >
        {scripts[id] ? (
          <GuideButton kind="gold" onClick={() => startShowMe(id)}>
            <Trans>Show me</Trans>
          </GuideButton>
        ) : (
          <span />
        )}
        {next && (
          <button
            type="button"
            onClick={() => openGuide(next)}
            className={css({
              minWidth: 0,
              padding: '6px 4px',
              border: 0,
              background: 'none',
              font: 'inherit',
              fontSize: 13,
              color: gw.muted,
              textAlign: 'right',
              cursor: 'pointer',
              '&:hover': { color: gw.text },
            })}
          >
            {t('Next: {{title}}', { title: info[next].title })}
          </button>
        )}
      </footer>
    </section>
  );
}

/** The guide tucked away: one press brings it back where it was. */
function SmallGuide({ id }: { id: GuideId }) {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const info = useGuideInfo();
  return (
    <div
      data-react-aria-top-layer="true"
      style={{
        position: 'fixed',
        zIndex: 3500,
        right: isNarrowWidth ? 12 : 18,
        bottom: isNarrowWidth ? MOBILE_NAV_SPACE : 18,
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        maxWidth: 300,
        padding: '4px 6px 4px 4px',
        borderRadius: 999,
        background: gw.surface,
        border: `1px solid ${gw.goldRule}`,
        boxShadow: gw.shadow,
        fontFamily: gw.font,
      }}
    >
      <button
        type="button"
        aria-label={t('Back to the guide: {{title}}', {
          title: info[id].title,
        })}
        onClick={() => setGuideSmall(false)}
        className={css({
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          minWidth: 0,
          minHeight: 32,
          padding: '0 8px 0 10px',
          border: 0,
          background: 'none',
          color: gw.text,
          font: 'inherit',
          fontSize: 13,
          fontWeight: 600,
          cursor: 'pointer',
        })}
      >
        <SvgBookReference
          width={14}
          height={14}
          style={{ color: gw.gold, flexShrink: 0 }}
        />
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {info[id].title}
        </span>
      </button>
      <button
        type="button"
        className={iconButton}
        aria-label={t('Close guide')}
        title={t('Close')}
        onClick={closeGuide}
      >
        <CrossIcon />
      </button>
    </div>
  );
}

function CrossIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M1.5 1.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
