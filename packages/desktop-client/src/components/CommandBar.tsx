import { useEffect, useState } from 'react';
import type { ComponentProps, ComponentType, ReactNode, SVGProps } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { View } from '@actual-app/components/view';
import { css } from '@emotion/css';
import { Command } from 'cmdk';

import { setBarPopup, useBarPopup } from '#components/guapwise/barStore';
import { GUIDE_IDS, isGuideId } from '#components/guapwise/guides/guideIds';
import { openGuide } from '#components/guapwise/guides/guideStore';
import { useGuideInfo } from '#components/guapwise/guides/useGuides';
import { useShowGwSidebar } from '#components/guapwise/GwSidebar';
import {
  LineAccount,
  LineAddAccount,
  LineBank,
  LineBudget,
  LineEye,
  LineGuides,
  LineHelp,
  LineInsights,
  LinePlus,
  LineReport,
  LineSettings,
} from '#components/guapwise/lineIcons';
import { gw } from '#components/guapwise/tokens';
import { SidebarBalance } from '#components/sidebar/redesign/SidebarBalance';
import { getSidebarMenuItemPath } from '#components/sidebar/sidebarMenu';
import { useSidebarMenuItemDetails } from '#components/sidebar/useSidebarMenuItemDetails';
import { useAccounts } from '#hooks/useAccounts';
import { useCategories } from '#hooks/useCategories';
import { useDashboardPages } from '#hooks/useDashboardPages';
import { useModalState } from '#hooks/useModalState';
import { useNavigate } from '#hooks/useNavigate';
import { useReports } from '#hooks/useReports';
import { useSidebarMenu } from '#hooks/useSidebarMenu';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { replaceModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';
import type { Binding, SheetFields } from '#spreadsheet';
import {
  accountBalance,
  allAccountBalance,
  offBudgetAccountBalance,
  onBudgetAccountBalance,
} from '#spreadsheet/bindings';

type SearchableItem = {
  id: string;
  /** The name to display and use for searching */
  name: string;
  /**
   * The item content to display. If not provided, {@link SearchableItem.name `name`} will be used.
   *
   * Meant for complex items that want to display more than just static text.
   */
  content?: ReactNode;
  Icon:
    | ComponentType<SVGProps<SVGElement>>
    | ComponentType<SVGProps<SVGSVGElement>>;
};

type SearchSection = {
  key: string;
  heading: string;
  items: Readonly<SearchableItem[]>;
  onSelect: (item: Pick<SearchableItem, 'id'>) => void;
};

type BalanceRowProps<FieldName extends SheetFields<'account'>> = {
  label: string;
  binding: Binding<'account', FieldName>;
} & Pick<
  ComponentProps<typeof SidebarBalance<FieldName>>,
  'includes' | 'accountId'
>;

function BalanceRow<FieldName extends SheetFields<'account'>>({
  label,
  binding,
  includes,
  accountId,
}: BalanceRowProps<FieldName>) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        flex: 1,
      }}
    >
      <Text style={{ flex: 1 }}>{label}</Text>
      {/* GuapWise: counts other currencies in the budget's, as the sidebar
          does. */}
      <SidebarBalance
        binding={binding}
        includes={includes}
        accountId={accountId}
        style={{ ...styles.tnum, opacity: 0.9 }}
      />
    </View>
  );
}

export function CommandBar() {
  const { t } = useTranslation();
  const open = useBarPopup() === 'search';
  const setOpen = (next: boolean) => setBarPopup(next ? 'search' : null);
  const [search, setSearch] = useState('');
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const showGwSidebar = useShowGwSidebar();
  const [isPrivatePref, setIsPrivatePref] = useSyncedPref('isPrivacyEnabled');
  const isPrivate = String(isPrivatePref) === 'true';
  const [budgetType = 'envelope'] = useSyncedPref('budgetType');
  const { data: categories } = useCategories();
  const categoryItems = (categories?.grouped ?? [])
    .filter(group => !group.is_income && !group.hidden)
    .flatMap(group =>
      (group.categories ?? [])
        .filter(category => !category.hidden)
        .map(category => ({
          id: category.id,
          name: category.name,
          Icon: LineBudget,
        })),
    );
  const { modalStack } = useModalState();
  const guides = useGuideInfo();

  const { availableItems: menuItems } = useSidebarMenu();
  const menuItemDetails = useSidebarMenuItemDetails();

  const navigationItems = [
    ...menuItems.map(item => ({
      id: item.id === 'reports' ? 'reports-nav' : item.id,
      name: menuItemDetails[item.id].title,
      path: getSidebarMenuItemPath(item.id, !item.hidden),
      Icon: menuItemDetails[item.id].Icon,
    })),
    {
      id: 'accounts',
      name: t('All accounts'),
      path: '/accounts',
      content: (
        <BalanceRow<'accounts-balance'>
          label={t('All accounts')}
          binding={allAccountBalance()}
          includes={account => !account.closed}
        />
      ),
      Icon: LineAccount,
    },
    { id: 'guides', name: t('Guides'), path: '/guides', Icon: LineGuides },
    {
      id: 'settings',
      name: t('Settings'),
      path: '/settings',
      Icon: LineSettings,
    },
  ];

  const { data: allAccounts = [] } = useAccounts();
  const { data: customReports = [] } = useReports();
  const { data: dashboardPages = [] } = useDashboardPages();

  const accounts = allAccounts.filter(acc => !acc.closed);

  // Do not open the search over a modal
  const hasModal = modalStack.length > 0;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        if (!hasModal) setBarPopup('search');
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [hasModal]);

  const handleNavigate = (path: string, state?: object) => {
    setOpen(false);
    void navigate(path, { state });
  };

  const actions = [
    ...(showGwSidebar
      ? [
          {
            id: 'add-payment',
            name: t('Add a payment'),
            Icon: LinePlus,
            run: () => setBarPopup('quick-add'),
          },
        ]
      : []),
    {
      id: 'add-account',
      name: t('Add account'),
      Icon: LineAddAccount,
      run: () => {
        setOpen(false);
        dispatch(replaceModal({ modal: { name: 'add-account', options: {} } }));
      },
    },
    {
      id: 'hide-amounts',
      name: isPrivate ? t('Show amounts') : t('Hide amounts'),
      Icon: LineEye,
      run: () => {
        setOpen(false);
        setIsPrivatePref(String(!isPrivate));
      },
    },
  ];

  const sections: SearchSection[] = [
    {
      key: 'navigation',
      heading: t('Go to'),
      items: navigationItems,
      onSelect: ({ id }) => {
        const item = navigationItems.find(item => item.id === id);
        if (item) handleNavigate(item.path);
      },
    },
    {
      key: 'actions',
      heading: t('Do'),
      items: actions,
      onSelect: ({ id }) => actions.find(action => action.id === id)?.run(),
    },
    {
      key: 'accounts',
      heading: t('Accounts'),
      items: [
        {
          id: 'onbudget',
          name: t('Budget accounts'),
          content: (
            <BalanceRow<'onbudget-accounts-balance'>
              label={t('Budget accounts')}
              binding={onBudgetAccountBalance()}
              includes={account => !account.offbudget && !account.closed}
            />
          ),
          Icon: LineAccount,
        },
        {
          id: 'offbudget',
          name: t('Tracking accounts'),
          content: (
            <BalanceRow<'offbudget-accounts-balance'>
              label={t('Tracking accounts')}
              binding={offBudgetAccountBalance()}
              includes={account => !!account.offbudget && !account.closed}
            />
          ),
          Icon: LineAccount,
        },
        ...accounts.map(account => ({
          ...account,
          content: (
            <BalanceRow<'balance'>
              label={account.name}
              binding={accountBalance(account.id)}
              accountId={account.id}
            />
          ),
          Icon: LineBank,
        })),
      ],
      onSelect: ({ id }) => handleNavigate(`/accounts/${id}`),
    },
    {
      key: 'categories',
      heading: t('Categories'),
      // Long lists only show once there is something to look for
      items:
        search.trim() === '' || budgetType === 'tracking' ? [] : categoryItems,
      onSelect: ({ id }) => handleNavigate('/budget', { categoryId: id }),
    },
    {
      key: 'reports',
      heading: t('Insights'),
      items: dashboardPages.map(dashboardPage => ({
        ...dashboardPage,
        Icon: LineInsights,
      })),
      onSelect: ({ id }) => handleNavigate(`/reports/${id}`),
    },
    {
      key: 'reports-custom',
      heading: t('Custom reports'),
      items: customReports.map(report => ({
        ...report,
        Icon: LineReport,
      })),
      onSelect: ({ id }) => handleNavigate(`/reports/custom/${id}`),
    },
    {
      key: 'help',
      heading: t('Guides'),
      items:
        search.trim() === ''
          ? []
          : [
              { id: 'stuck', name: t('I am stuck'), Icon: LineHelp },
              ...GUIDE_IDS.map(id => ({
                id,
                name: guides[id].title,
                Icon: LineGuides,
              })),
            ],
      onSelect: ({ id }) => {
        if (isGuideId(id)) {
          setOpen(false);
          openGuide(id);
        } else {
          handleNavigate('/guides/stuck');
        }
      },
    },
  ];

  const searchLower = search.toLowerCase();
  const filteredSections = sections.map(section => ({
    ...section,
    items: section.items.filter(item =>
      item.name.toLowerCase().includes(searchLower),
    ),
  }));
  const hasResults = filteredSections.some(section => !!section.items.length);

  return (
    <Command.Dialog
      vimBindings
      open={open}
      onOpenChange={next => {
        setOpen(next);
        if (!next) setSearch('');
      }}
      label={t('Command Bar')}
      aria-label={t('Command Bar')}
      shouldFilter={false}
      className={css({
        position: 'fixed',
        top: '16%',
        left: '50%',
        transform: 'translateX(-50%)',
        width: '90%',
        maxWidth: 560,
        backgroundColor: gw.surface,
        border: `1px solid ${gw.line}`,
        color: gw.text,
        borderRadius: 20,
        boxShadow: gw.shadow,
        overflow: 'hidden',
        zIndex: 3001,
      })}
    >
      <Command.Input
        autoFocus
        placeholder={t('Find a screen, account, category or guide')}
        value={search}
        onValueChange={setSearch}
        className={css({
          width: '100%',
          boxSizing: 'border-box',
          padding: '18px 20px',
          border: 0,
          borderBottom: `1px solid ${gw.surfaceRaised}`,
          background: 'transparent',
          color: gw.text,
          font: 'inherit',
          fontSize: 17,
          outline: 'none',
          '&::placeholder': { color: gw.muted },
        })}
      />
      <Command.List
        className={css({
          maxHeight: 'min(420px, 56vh)',
          overflowY: 'auto',
          padding: '8px 0',
          // Hide the scrollbar
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': {
            display: 'none',
          },
          // Ensure content is still scrollable
          msOverflowStyle: 'none',
        })}
      >
        {filteredSections.map(
          section =>
            !!section.items.length && (
              <Command.Group
                key={section.key}
                heading={section.heading}
                className={css({
                  padding: '0 8px',
                  '& [cmdk-group-heading]': {
                    padding: '10px 12px 4px',
                    fontSize: 13,
                    fontWeight: 600,
                    color: gw.muted,
                  },
                })}
              >
                {section.items.map(({ id, name, Icon, content }) => (
                  <Command.Item
                    key={id}
                    onSelect={() => section.onSelect({ id })}
                    value={name}
                    className={css({
                      padding: '0 12px',
                      minHeight: 40,
                      cursor: 'pointer',
                      fontSize: 15,
                      borderRadius: 12,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      '& > svg': { color: gw.muted },
                      // Avoid showing mouse hover styles when using keyboard navigation
                      '[data-cmdk-list]:not([data-cmdk-list-nav-active]) &:hover':
                        {
                          backgroundColor: gw.tile,
                        },

                      "&[data-selected='true']": {
                        backgroundColor: gw.tile,
                      },
                    })}
                  >
                    <Icon width={19} height={19} />
                    {content || name}
                  </Command.Item>
                ))}
              </Command.Group>
            ),
        )}

        {!hasResults && (
          <Command.Empty
            className={css({
              padding: '16px',
              textAlign: 'center',
              fontSize: '0.9rem',
              color: gw.muted,
            })}
          >
            <Trans>Nothing found</Trans>
          </Command.Empty>
        )}
      </Command.List>
    </Command.Dialog>
  );
}
