import { GridList } from 'react-aria-components';
import { useTranslation } from 'react-i18next';

import { AnimatedLoading } from '@actual-app/components/icons/AnimatedLoading';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { RuleEntity } from '@actual-app/core/types/models';

import { MOBILE_NAV_SPACE } from '#components/mobile/MobileNavTabs';

import { RulesListItem } from './RulesListItem';

type RulesListProps = {
  rules: RuleEntity[];
  isLoading: boolean;
  isFiltered?: boolean;
  onRulePress: (rule: RuleEntity) => void;
  onRuleDelete: (rule: RuleEntity) => void;
};

export function RulesList({
  rules,
  isLoading,
  isFiltered = false,
  onRulePress,
  onRuleDelete,
}: RulesListProps) {
  const { t } = useTranslation();

  if (isLoading && rules.length === 0) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          paddingTop: 100,
        }}
      >
        <AnimatedLoading style={{ width: 25, height: 25 }} />
      </View>
    );
  }

  if (rules.length === 0) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 20,
        }}
      >
        <Text
          style={{
            fontSize: 16,
            color: theme.pageTextSubdued,
            textAlign: 'center',
          }}
        >
          {isFiltered
            ? t('No rule fits your search.')
            : t(
                'No rules yet. A rule can fill in a category or rename a payee for you, each time a payment comes in.',
              )}
        </Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, overflow: 'auto', padding: '0 16px' }}>
      <GridList
        aria-label={t('Rules')}
        aria-busy={isLoading || undefined}
        items={rules}
        // A row would otherwise open with the search of when it was drawn
        dependencies={[onRulePress, onRuleDelete]}
        style={{
          // Not a Virtualizer: a rule grows by a line once its names have
          // loaded, and the lines below would not move down with it
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          paddingBottom: MOBILE_NAV_SPACE,
        }}
      >
        {rule => (
          <RulesListItem
            value={rule}
            onAction={() => onRulePress(rule)}
            onDelete={() => onRuleDelete(rule)}
          />
        )}
      </GridList>
      {isLoading && (
        <View
          style={{
            alignItems: 'center',
            paddingTop: 20,
          }}
        >
          <AnimatedLoading style={{ width: 20, height: 20 }} />
        </View>
      )}
    </View>
  );
}
