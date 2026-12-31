import React from 'react';
import type { GridListItemProps } from 'react-aria-components';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgRightArrow2 } from '@actual-app/components/icons/v0';
import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import type { RuleEntity } from '@actual-app/core/types/models';
import type { WithRequired } from '@actual-app/core/types/util';

import { RuleStage, RuleThen, RuleWhen } from '#components/guapwise/RuleWords';
import { gw } from '#components/guapwise/tokens';
import { ActionableGridListItem } from '#components/mobile/ActionableGridListItem';

type RulesListItemProps = {
  onDelete: () => void;
} & WithRequired<GridListItemProps<RuleEntity>, 'value'>;

export function RulesListItem({
  value: rule,
  onDelete,
  style,
  ...props
}: RulesListItemProps) {
  const { t } = useTranslation();

  return (
    <ActionableGridListItem
      id={rule.id}
      value={rule}
      textValue={t('Rule {{id}}', { id: rule.id })}
      style={{ ...styles.mobileListItem, padding: '10px 16px', ...style }}
      actions={
        <Button
          variant="bare"
          onPress={onDelete}
          style={{
            color: theme.errorText,
            width: '100%',
          }}
        >
          <Trans>Delete</Trans>
        </Button>
      }
      {...props}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          width: '100%',
          fontSize: 14,
          textAlign: 'left',
        }}
      >
        <div>
          <RuleWhen rule={rule} />
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <SvgRightArrow2
            aria-hidden
            width={11}
            height={11}
            style={{ color: gw.gold, flexShrink: 0, marginTop: 5 }}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <RuleThen rule={rule} />
          </div>
          <RuleStage stage={rule.stage} />
        </div>
      </div>
    </ActionableGridListItem>
  );
}
