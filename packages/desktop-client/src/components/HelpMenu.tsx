import { useRef } from 'react';
import type { ReactNode } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { Trans, useTranslation } from 'react-i18next';
import { useLocation, useSearchParams } from 'react-router';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { css } from '@emotion/css';
import { useToggle } from 'usehooks-ts';

import { accountTypeOf, familyOf } from '#components/guapwise/accountTypes';
import { useForecast } from '#components/guapwise/forecast/forecastStore';
import { guidesForScreen } from '#components/guapwise/guides/guidesForScreen';
import {
  closeGuide,
  openGuide,
  startShowMe,
} from '#components/guapwise/guides/guideStore';
import { useGuideInfo } from '#components/guapwise/guides/useGuides';
import { GwPopover } from '#components/guapwise/GwPopover';
import { IconTile } from '#components/guapwise/IconTile';
import { IconButton } from '#components/guapwise/phone/ui';
import { gw } from '#components/guapwise/tokens';
import { useAccount } from '#hooks/useAccount';
import { useNavigate } from '#hooks/useNavigate';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

const rowClass = css({
  display: 'block',
  width: '100%',
  padding: '8px 10px',
  borderRadius: 8,
  border: 0,
  background: 'transparent',
  color: gw.text,
  font: 'inherit',
  fontSize: 14,
  textAlign: 'left',
  cursor: 'pointer',
  '&:hover': { background: gw.tile },
});

function Row({
  onPress,
  children,
}: {
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className={rowClass} onClick={onPress}>
      {children}
    </button>
  );
}

/**
 * Help, on every screen: the guides that fit what you are looking at, then
 * the way to everything else. The ? key opens it too.
 */
export const HelpMenu = () => {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const [isMenuOpen, toggleMenuOpen, setMenuOpen] = useToggle();
  const menuButtonRef = useRef(null);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const isForecast = useForecast().status.active;
  const accountId = /^\/accounts\/([^/]+)/.exec(pathname)?.[1] ?? '';
  const account = useAccount(accountId);
  const [savedType] = useSyncedPref(`guapwise-account-type-${accountId}`);
  const info = useGuideInfo();

  useHotkeys('?', () => setMenuOpen(true), { useKey: true });

  const guides = guidesForScreen({
    pathname,
    tab: params.get('tab'),
    accountFamily: account
      ? familyOf(accountTypeOf(account, savedType, 0))
      : null,
    isForecast,
  });

  function choose(action: () => void) {
    setMenuOpen(false);
    action();
  }

  function goTo(path: string) {
    if (isNarrowWidth) {
      closeGuide();
    }
    void navigate(path);
  }

  return (
    <>
      {isNarrowWidth ? (
        <IconButton
          ref={menuButtonRef}
          icon="help"
          label={t('Help')}
          data-guide="help"
          data-testid="help-menu-button"
          onClick={toggleMenuOpen}
          style={{ marginLeft: 8 }}
        />
      ) : (
        <IconTile
          ref={menuButtonRef}
          icon="help"
          label={t('Help')}
          guide="help"
          data-testid="help-menu-button"
          onClick={toggleMenuOpen}
        />
      )}

      <GwPopover
        placement="bottom end"
        triggerRef={menuButtonRef}
        isOpen={isMenuOpen}
        onOpenChange={() => setMenuOpen(false)}
        width={310}
        style={{ padding: 8, fontFamily: gw.font }}
      >
        <div
          style={{
            padding: '6px 10px 4px',
            color: gw.muted,
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          <Trans>About this screen</Trans>
        </div>
        {guides.map(id => (
          <Row key={id} onPress={() => choose(() => openGuide(id))}>
            <span style={{ display: 'block', fontWeight: 600 }}>
              {info[id].title}
            </span>
            <span style={{ display: 'block', color: gw.muted, fontSize: 13 }}>
              {info[id].line}
            </span>
          </Row>
        ))}
        <div style={{ height: 1, margin: '6px 10px', background: gw.line }} />
        <Row onPress={() => choose(() => goTo('/guides/stuck'))}>
          <Trans>I am stuck</Trans>
        </Row>
        <Row onPress={() => choose(() => goTo('/guides'))}>
          <Trans>All guides</Trans>
        </Row>
        <Row onPress={() => choose(() => goTo('/guides/words'))}>
          <Trans>What the words mean</Trans>
        </Row>
        <Row onPress={() => choose(() => startShowMe('tour'))}>
          <Trans>Show me around</Trans>
        </Row>
        {!isNarrowWidth && (
          <Row
            onPress={() =>
              choose(() =>
                dispatch(pushModal({ modal: { name: 'keyboard-shortcuts' } })),
              )
            }
          >
            <Trans>Keyboard shortcuts</Trans>
          </Row>
        )}
      </GwPopover>
    </>
  );
};
