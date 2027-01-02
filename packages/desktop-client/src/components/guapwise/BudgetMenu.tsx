import { useRef } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { styles } from '@actual-app/components/styles';
import { Tooltip } from '@actual-app/components/tooltip';
import { css } from '@emotion/css';

import {
  closeAndCreateBudget,
  closeBudget,
} from '#budgetfiles/budgetfilesSlice';
import { useIsSharedServer } from '#components/ServerContext';
import { useNavigate } from '#hooks/useNavigate';
import { useDispatch } from '#redux';
import { isTouchDevice } from '#util/isTouchDevice';

import { GuapwiseLogoTile } from './GuapwiseLogo';
import { GwPopover } from './GwPopover';
import { PhoneIcon } from './phone/icons';
import { menuRowClass } from './SelectionMenu';
import { useSharedServer } from './sync/sharedServer';
import { useOpenSync } from './sync/SyncSettings';
import { gw } from './tokens';

type BudgetMenuProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
};

/**
 * The logo at the top of the sidebar. It opens a small menu: start a new
 * budget, or go to the list of budgets. The budget's name beside it opens the
 * same menu, so whether it is open is kept by the sidebar.
 */
export function BudgetMenu({ isOpen, onOpenChange }: BudgetMenuProps) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const sharedServer = useSharedServer();
  const isSignedIn = useIsSharedServer();
  const openSync = useOpenSync();

  return (
    <>
      <Tooltip
        content={t('Your budgets')}
        placement="right"
        style={styles.tooltip}
        triggerProps={{ delay: 500, isDisabled: isOpen || isTouchDevice() }}
      >
        <Button
          ref={triggerRef}
          variant="bare"
          aria-label={t('Your budgets')}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          data-guide="switch-file"
          className={css({
            backgroundColor: isOpen ? gw.tile : 'transparent',
            '&[data-hovered], &[data-focus-visible]': {
              backgroundColor: gw.tile,
            },
          })}
          style={{ padding: 4, flexShrink: 0 }}
          onPress={() => onOpenChange(!isOpen)}
        >
          <GuapwiseLogoTile />
        </Button>
      </Tooltip>
      <GwPopover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={onOpenChange}
        placement="bottom start"
        width={200}
        style={{ padding: 6, fontFamily: gw.font }}
      >
        <button
          type="button"
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- a menu that just opened
          autoFocus
          className={menuRowClass}
          onClick={() => {
            onOpenChange(false);
            // Not on an account of the budget they leave
            void navigate('/budget');
            void dispatch(closeAndCreateBudget());
          }}
        >
          <span style={{ color: gw.muted, display: 'flex' }}>
            <PhoneIcon name="plus" size={18} />
          </span>
          <Trans>New budget</Trans>
        </button>
        <button
          type="button"
          className={menuRowClass}
          onClick={() => {
            onOpenChange(false);
            void dispatch(closeBudget());
          }}
        >
          <span style={{ color: gw.muted, display: 'flex' }}>
            <PhoneIcon name="list" size={18} />
          </span>
          <Trans>All budgets</Trans>
        </button>
        {sharedServer && !isSignedIn && (
          <button
            type="button"
            className={menuRowClass}
            onClick={() => {
              onOpenChange(false);
              openSync();
            }}
          >
            <span style={{ color: gw.muted, display: 'flex' }}>
              <PhoneIcon name="cloud" size={18} />
            </span>
            <Trans>Sign in for laptop and phone</Trans>
          </button>
        )}
      </GwPopover>
    </>
  );
}
