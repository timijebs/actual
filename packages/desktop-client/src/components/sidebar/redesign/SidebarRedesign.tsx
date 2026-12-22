import { useTranslation } from 'react-i18next';

import { View } from '@actual-app/components/view';

import { useFxRatesKeeper } from '#components/guapwise/useCurrency';
import { blockSidebarPeek } from '#components/sidebar/peekGuard';
import { useSidebar } from '#components/sidebar/SidebarProvider';
import { SidebarShell } from '#components/sidebar/SidebarShell';
import { ToggleButton } from '#components/sidebar/ToggleButton';
import { useGlobalPref } from '#hooks/useGlobalPref';

import { AccountsSection } from './AccountsSection';
import { PrimaryNav } from './PrimaryNav';
import { SidebarFooter } from './SidebarFooter';
import { SidebarHeader } from './SidebarHeader';

const DEFAULT_SIDEBAR_WIDTH = 270;

export function SidebarRedesign() {
  const { t } = useTranslation();
  // GuapWise: keeps the rates of accounts in other currencies up to date.
  useFxRatesKeeper();
  const sidebar = useSidebar();
  const [isFloating = false, setFloatingSidebarPref] =
    useGlobalPref('floatingSidebar');

  const onFloat = () => {
    // Hiding slides the sidebar away into the slim rail, even when it was
    // peeked open earlier and left marked as open.
    if (!isFloating) {
      blockSidebarPeek();
      sidebar.setHidden(true);
    }
    setFloatingSidebarPref(!isFloating);
  };

  return (
    <SidebarShell
      defaultWidth={DEFAULT_SIDEBAR_WIDTH}
      className="sidebar-redesign"
    >
      <View
        role="navigation"
        aria-label={t('Sidebar')}
        style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}
      >
        <SidebarHeader>
          {!sidebar.alwaysFloats && (
            <ToggleButton isFloating={isFloating} onFloat={onFloat} />
          )}
        </SidebarHeader>

        <PrimaryNav />

        <AccountsSection />

        <SidebarFooter />
      </View>
    </SidebarShell>
  );
}
