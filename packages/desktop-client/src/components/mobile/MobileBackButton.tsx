import React from 'react';
import type { ComponentPropsWithoutRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';

import { PhoneIcon } from '#components/guapwise/phone/icons';
import { gw } from '#components/guapwise/tokens';
import { useNavigate } from '#hooks/useNavigate';

type MobileBackButtonProps = Omit<
  ComponentPropsWithoutRef<typeof Button>,
  'children'
>;

export function MobileBackButton({
  onPress,
  style,
  ...props
}: MobileBackButtonProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <Button
      variant="bare"
      aria-label={t('Back')}
      style={{
        width: 44,
        height: 44,
        flexShrink: 0,
        padding: 0,
        borderRadius: 15,
        backgroundColor: gw.surface,
        color: gw.text,
        ...style,
      }}
      onPress={onPress || (() => navigate(-1))}
      {...props}
    >
      <PhoneIcon name="left" size={20} />
    </Button>
  );
}
