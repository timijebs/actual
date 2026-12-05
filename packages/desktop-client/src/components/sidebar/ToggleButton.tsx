import React from 'react';
import type { ComponentPropsWithoutRef, CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgPin } from '@actual-app/components/icons/v1';
import { SvgArrowButtonLeft1 } from '@actual-app/components/icons/v2';
import { theme } from '@actual-app/components/theme';
import { Tooltip } from '@actual-app/components/tooltip';
import { View } from '@actual-app/components/view';

type ToggleButtonProps = {
  isFloating: boolean;
  onFloat: ComponentPropsWithoutRef<typeof Button>['onPress'];
  style?: CSSProperties;
};

export function ToggleButton({
  style,
  isFloating,
  onFloat,
}: ToggleButtonProps) {
  const { t } = useTranslation();
  return (
    <View className="float" style={{ ...style, flexShrink: 0 }}>
      {/* A tooltip says what it does, as the icon alone doesn't. */}
      <Tooltip
        content={
          isFloating ? t('Keep the sidebar open') : t('Hide the sidebar')
        }
        placement="bottom"
      >
        <Button
          variant="bare"
          aria-label={isFloating ? t('Pin sidebar') : t('Unpin sidebar')}
          onPress={onFloat}
          style={{
            color: theme.sidebarItemTextSubdued,
            width: 28,
            height: 28,
            borderRadius: 8,
            border: `1px solid ${theme.sidebarBorder}`,
          }}
        >
          {isFloating ? (
            <SvgPin
              style={{
                margin: -2,
                width: 15,
                height: 15,
                transform: 'rotate(45deg)',
              }}
            />
          ) : (
            <SvgArrowButtonLeft1 style={{ width: 13, height: 13 }} />
          )}
        </Button>
      </Tooltip>
    </View>
  );
}
