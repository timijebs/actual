import { useState } from 'react';
import type { ReactNode } from 'react';

import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';

import { BudgetMenu } from '#components/guapwise/BudgetMenu';
import { hasMacOSWindowButtons } from '#components/sidebar/SidebarShell';

import { SidebarBudgetName } from './SidebarBudgetName';
import { SyncStatusLine } from './SyncStatusLine';

const MAC_WINDOW_BUTTONS_INSET = spacing.xl + spacing.md;

type SidebarHeaderProps = {
  children?: ReactNode;
};

export function SidebarHeader({ children }: SidebarHeaderProps) {
  const [isEditingName, setIsEditingName] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        padding: `${spacing.md}px ${spacing.md}px ${spacing.sm}px`,
        paddingTop: hasMacOSWindowButtons()
          ? MAC_WINDOW_BUTTONS_INSET
          : spacing.md,
        borderBottom: `1px solid ${theme.sidebarBorder}`,
        userSelect: 'none',
        flexShrink: 0,
      }}
    >
      <BudgetMenu isOpen={isMenuOpen} onOpenChange={setIsMenuOpen} />
      <View style={{ position: 'relative', minWidth: 0, flex: 1 }}>
        <SidebarBudgetName
          isEditing={isEditingName}
          onEditingChange={setIsEditingName}
          onOpenMenu={() => setIsMenuOpen(true)}
        />
        <View style={{ visibility: isEditingName ? 'hidden' : undefined }}>
          <SyncStatusLine />
        </View>
      </View>
      {!isEditingName && children}
    </View>
  );
}
