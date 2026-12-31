import React from 'react';
import { useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { theme } from '@actual-app/components/theme';
import type { NewRuleEntity, RuleEntity } from '@actual-app/core/types/models';

import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import { RuleForm } from '#components/guapwise/RuleForm';
import type { RuleHints } from '#components/guapwise/SimpleRuleForm';
import { MobileSheet } from '#components/mobile/MobileSheet';

type EditRuleModalProps = {
  rule: RuleEntity | NewRuleEntity;
  hints?: RuleHints;
  onSave?: (rule: RuleEntity) => void;
};

export function EditRuleModal({
  rule: defaultRule,
  hints,
  onSave: originalOnSave,
}: EditRuleModalProps) {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();

  if (isNarrowWidth) {
    return (
      <MobileSheet name="edit-rule" title={t('Rule')}>
        {({ close }) => (
          <RuleForm
            rule={defaultRule}
            hints={hints}
            isSheet
            onSave={rule => {
              originalOnSave?.(rule);
              close();
            }}
            onCancel={close}
            fullStyle={{ height: '70vh', padding: '0 12px 12px' }}
          />
        )}
      </MobileSheet>
    );
  }

  return (
    <Modal name="edit-rule">
      {({ state }) => (
        <>
          <ModalHeader
            title={t('Rule')}
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          <RuleForm
            rule={defaultRule}
            hints={hints}
            onSave={rule => {
              originalOnSave?.(rule);
              state.close();
            }}
            onCancel={() => state.close()}
            fullStyle={{
              maxWidth: '100%',
              width: 900,
              height: '80vh',
              flexGrow: 0,
              flexShrink: 0,
              flexBasis: 'auto',
              overflow: 'hidden',
              color: theme.pageTextLight,
            }}
          />
        </>
      )}
    </Modal>
  );
}
