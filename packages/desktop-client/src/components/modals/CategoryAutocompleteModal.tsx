import React from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';

import { CategoryAutocomplete } from '#components/autocomplete/CategoryAutocomplete';
import { Modal } from '#components/common/Modal';
import { SectionLabel } from '#components/forms';
import { PickCategorySheet } from '#components/guapwise/phone/PickSheets';
import { SheetNameProvider } from '#hooks/useSheetName';
import type { Modal as ModalType } from '#modals/modalsSlice';

type CategoryAutocompleteModalProps = Extract<
  ModalType,
  { name: 'category-autocomplete' }
>['options'];

export function CategoryAutocompleteModal(
  props: CategoryAutocompleteModalProps,
) {
  const { isNarrowWidth } = useResponsive();
  return isNarrowWidth ? (
    <PickCategorySheet {...props} />
  ) : (
    <CategoryPopUp {...props} />
  );
}

function CategoryPopUp({
  month,
  onSelect,
  categoryGroups,
  showHiddenCategories,
  showNoneOption,
  closeOnSelect,
  clearOnSelect,
  onClose,
}: CategoryAutocompleteModalProps) {
  const { t } = useTranslation();
  const defaultAutocompleteProps = {
    // GuapWise: on desktop it's a pop-up, tall enough to scan the list.
    containerProps: { style: { height: 340 } },
  };

  return (
    <Modal
      name="category-autocomplete"
      noAnimation
      onClose={onClose}
      containerProps={{
        style: {
          height: 440,
          backgroundColor: theme.menuAutoCompleteBackground,
        },
      }}
    >
      {({ state }) => (
        <View>
          <SectionLabel
            title={t('Category')}
            style={{
              alignSelf: 'center',
              color: theme.menuAutoCompleteText,
              marginBottom: 10,
            }}
          />
          <View style={{ flex: 1 }}>
            <SheetNameProvider
              name={month ? monthUtils.sheetForMonth(month) : ''}
            >
              <CategoryAutocomplete
                focused
                embedded
                closeOnBlur={false}
                closeOnSelect={closeOnSelect}
                clearOnSelect={clearOnSelect}
                showSplitOption={false}
                onClose={() => state.close()}
                {...defaultAutocompleteProps}
                onSelect={onSelect}
                categoryGroups={categoryGroups}
                showHiddenCategories={showHiddenCategories}
                value={null}
              />
            </SheetNameProvider>
          </View>
          {showNoneOption && (
            <View style={{ flexShrink: 0, padding: 5 }}>
              <Button
                variant="menu"
                onPress={() => {
                  onSelect(null, '');
                  state.close();
                }}
              >
                <Trans>Uncategorized</Trans>
              </Button>
            </View>
          )}
        </View>
      )}
    </Modal>
  );
}
