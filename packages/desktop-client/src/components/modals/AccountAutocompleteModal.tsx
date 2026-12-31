import React from 'react';
import { useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { AccountAutocomplete } from '#components/autocomplete/AccountAutocomplete';
import { Modal } from '#components/common/Modal';
import { SectionLabel } from '#components/forms';
import { PickAccountSheet } from '#components/guapwise/phone/PickSheets';
import type { Modal as ModalType } from '#modals/modalsSlice';

type AccountAutocompleteModalProps = Extract<
  ModalType,
  { name: 'account-autocomplete' }
>['options'];

export function AccountAutocompleteModal(props: AccountAutocompleteModalProps) {
  const { isNarrowWidth } = useResponsive();
  return isNarrowWidth ? (
    <PickAccountSheet {...props} />
  ) : (
    <AccountPopUp {...props} />
  );
}

function AccountPopUp({
  onSelect,
  includeClosedAccounts,
  hiddenAccounts,
  onClose,
}: AccountAutocompleteModalProps) {
  const { t } = useTranslation();
  const defaultAutocompleteProps = {
    containerProps: { style: { height: 275 } },
  };

  return (
    <Modal
      name="account-autocomplete"
      noAnimation
      onClose={onClose}
      containerProps={{
        style: {
          height: 275,
          backgroundColor: theme.menuAutoCompleteBackground,
        },
      }}
    >
      {({ state }) => (
        <View>
          <SectionLabel
            title={t('Account')}
            style={{
              alignSelf: 'center',
              color: theme.menuAutoCompleteText,
              marginBottom: 10,
            }}
          />
          <View style={{ flex: 1 }}>
            <AccountAutocomplete
              focused
              embedded
              closeOnBlur={false}
              onClose={() => state.close()}
              {...defaultAutocompleteProps}
              onSelect={onSelect}
              includeClosedAccounts={includeClosedAccounts}
              hiddenAccounts={hiddenAccounts}
              value={null}
            />
          </View>
        </View>
      )}
    </Modal>
  );
}
