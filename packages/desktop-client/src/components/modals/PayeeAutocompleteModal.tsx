import React from 'react';
import { Trans } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { PayeeAutocomplete } from '#components/autocomplete/PayeeAutocomplete';
import { Modal } from '#components/common/Modal';
import { PickPayeeSheet } from '#components/guapwise/phone/PickSheets';
import { useAccounts } from '#hooks/useAccounts';
import { useNavigate } from '#hooks/useNavigate';
import { usePayees } from '#hooks/usePayees';
import type { Modal as ModalType } from '#modals/modalsSlice';

type PayeeAutocompleteModalProps = Extract<
  ModalType,
  { name: 'payee-autocomplete' }
>['options'];

export function PayeeAutocompleteModal(props: PayeeAutocompleteModalProps) {
  const { isNarrowWidth } = useResponsive();
  return isNarrowWidth ? (
    <PickPayeeSheet {...props} />
  ) : (
    <PayeePopUp {...props} />
  );
}

function PayeePopUp({
  onSelect,
  showNoneOption,
  onClose,
}: PayeeAutocompleteModalProps) {
  const { data: payees = [] } = usePayees();
  const { data: accounts = [] } = useAccounts();
  const navigate = useNavigate();

  const defaultAutocompleteProps = {
    containerProps: { style: { height: 275 } },
  };

  const onManagePayees = () => navigate('/settings/payees');

  return (
    <Modal
      name="payee-autocomplete"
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
          <View style={{ flex: 1 }}>
            <PayeeAutocomplete
              payees={payees}
              accounts={accounts}
              focused
              embedded
              closeOnBlur={false}
              onClose={() => state.close()}
              onManagePayees={onManagePayees}
              showManagePayees
              showMakeTransfer
              {...defaultAutocompleteProps}
              onSelect={onSelect}
              value={null}
            />
          </View>
          {showNoneOption && (
            <View style={{ flexShrink: 0, padding: 5 }}>
              <Button
                variant="menu"
                onPress={() => {
                  onSelect(null);
                  state.close();
                }}
              >
                <Trans>No payee</Trans>
              </Button>
            </View>
          )}
        </View>
      )}
    </Modal>
  );
}
