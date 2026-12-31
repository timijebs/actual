import type { ComponentType, SVGProps } from 'react';
import { useTranslation } from 'react-i18next';

import {
  LineBank,
  LineBills,
  LineBudget,
  LineInsights,
  LinePayees,
  LineRules,
  LineTag,
} from '#components/guapwise/lineIcons';

import type { SidebarMenuItemId } from './sidebarMenu';

type SidebarMenuItemDetails = {
  title: string;
  Icon:
    | ComponentType<SVGProps<SVGElement>>
    | ComponentType<SVGProps<SVGSVGElement>>;
};

export function useSidebarMenuItemDetails(): Record<
  SidebarMenuItemId,
  SidebarMenuItemDetails
> {
  const { t } = useTranslation();

  return {
    budget: { title: t('Budget'), Icon: LineBudget },
    reports: { title: t('Insights'), Icon: LineInsights },
    schedules: { title: t('Bills and repeats'), Icon: LineBills },
    payees: { title: t('Payees'), Icon: LinePayees },
    tags: { title: t('Tags'), Icon: LineTag },
    rules: { title: t('Rules'), Icon: LineRules },
    'bank-sync': { title: t('Bank connections'), Icon: LineBank },
  };
}
