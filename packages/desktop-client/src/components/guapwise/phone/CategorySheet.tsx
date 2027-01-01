import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { targetForMonth } from '@actual-app/core/shared/guapwise-targets';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import type { CategoryEntity } from '@actual-app/core/types/models';

import { useBudgetActions } from '#budget';
import { CategoryAccountsCard } from '#components/guapwise/CategoryAccounts';
import { categoryHint, hintColours } from '#components/guapwise/categoryHint';
import {
  Description,
  monthNoteId,
  NotesCard,
  SpendingAverage,
  TargetCard,
  UpcomingBox,
} from '#components/guapwise/CategoryPane';
import { spentText, sumAmounts } from '#components/guapwise/PlanTable';
import { describeCategory, splitEmoji } from '#components/guapwise/planUtils';
import { describeTarget } from '#components/guapwise/TargetEditor';
import { gw } from '#components/guapwise/tokens';
import { useTargets } from '#components/guapwise/useTarget';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useLocale } from '#hooks/useLocale';
import { useNavigate } from '#hooks/useNavigate';
import { useQuery } from '#hooks/useQuery';
import { pushModal } from '#modals/modalsSlice';
import type { PhoneCategoryOptions } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import { PhoneIcon } from './icons';
import type { PhoneIconName } from './icons';
import { PhoneSheet } from './PhoneSheet';
import {
  CategoryRing,
  IconButton,
  LinkRow,
  Money,
  PhoneCard,
  phoneRowClass,
  pressable,
  RowText,
  SectionLabel,
} from './ui';
import { useBudgetNumbers } from './useBudgetNumbers';
import type { CategoryMonth } from './useBudgetNumbers';
import { useCategoryMenus } from './useCategoryMenus';

/** Everything about one category this month, opened from its row. */
export function CategorySheet({ categoryId, month }: PhoneCategoryOptions) {
  const { data } = useCategories();
  const category = data?.list.find(each => each.id === categoryId);
  const categoryMonth = useBudgetNumbers(month, category ? [category] : []).get(
    categoryId,
  );
  if (!category || !categoryMonth) return null;

  return (
    <PhoneSheet
      name="guapwise-mobile-category"
      title={category.name}
      isTitleHidden
      isTall
    >
      {({ close }) => (
        <CategoryDetails
          category={category}
          groupName={
            data?.grouped.find(group => group.id === category.group)?.name ?? ''
          }
          month={month}
          categoryMonth={categoryMonth}
          onClose={close}
        />
      )}
    </PhoneSheet>
  );
}

function CategoryDetails({
  category,
  groupName,
  month,
  categoryMonth: { numbers, status, progress, need, upcoming },
  onClose,
}: {
  category: CategoryEntity;
  groupName: string;
  month: string;
  categoryMonth: CategoryMonth;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const locale = useLocale();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { openCategoryMenu } = useCategoryMenus();
  const applyBudgetAction = useBudgetActions();
  const targets = useTargets(category.id);
  const target = targetForMonth(targets, month);
  const { emoji, label } = splitEmoji(category.name);
  const { budgeted, spent, balance } = numbers;
  const { text: hint, tone } = categoryHint(
    t,
    format,
    numbers,
    upcoming,
    month,
  );
  const { forBills } = describeCategory(numbers);
  const options = { categoryId: category.id, month };
  const showPayments = () => {
    onClose();
    void navigate(`/categories/${category.id}?month=${month}`);
  };

  return (
    <>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <CategoryRing
          size={64}
          emoji={emoji}
          label={label}
          status={status}
          progress={progress}
        />
        <div aria-hidden="true" style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 21,
              fontWeight: 700,
              lineHeight: 1.2,
              letterSpacing: '-0.01em',
              overflowWrap: 'anywhere',
            }}
          >
            {label}
          </div>
          <div style={{ marginTop: 3, fontSize: 14, color: gw.muted }}>
            {groupName} · {monthUtils.format(month, 'MMMM', locale)}
          </div>
        </div>
        <IconButton
          icon="more"
          label={t('Rename, hide or delete')}
          onClick={() => openCategoryMenu(category.id, { onDeleted: onClose })}
        />
      </header>

      <div>
        <div style={{ color: gw.muted, fontSize: 14 }}>
          <Trans>Available</Trans>
        </div>
        <Money
          size={36}
          weight={700}
          colour={balance < 0 ? gw.red : gw.text}
          style={{ letterSpacing: '-0.02em', lineHeight: 1.2 }}
          data-testid="category-available"
        >
          {format(balance, 'financial')}
        </Money>
        {hint && (
          <div style={{ marginTop: 2 }}>
            <Money size={14} weight={500} colour={hintColours[tone]}>
              {hint}
            </Money>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <Action
          icon="plus"
          isAccent
          onPress={() =>
            dispatch(
              pushModal({ modal: { name: 'guapwise-phone-assign', options } }),
            )
          }
        >
          <Trans>Assign</Trans>
        </Action>
        <Action
          icon="move"
          guide="phone-move"
          onPress={() =>
            dispatch(
              pushModal({ modal: { name: 'guapwise-phone-move', options } }),
            )
          }
        >
          {balance < 0 ? <Trans>Cover</Trans> : <Trans>Move</Trans>}
        </Action>
        <Action icon="list" onPress={showPayments}>
          <Trans>Payments</Trans>
        </Action>
      </div>

      <PhoneCard style={{ padding: '8px 14px 12px' }}>
        <SumLine
          label={t('Carried over')}
          value={format(balance - budgeted - spent, 'financial')}
        />
        <SumLine label={t('Assigned')} value={format(budgeted, 'financial')} />
        <SumLine label={t('Spent')} value={spentText(format, spent)} />
        <SpendingAverage categoryId={category.id} month={month} />
        {upcoming.length > 0 && (
          <div style={{ marginTop: 8 }}>
            <UpcomingBox
              category={category}
              items={upcoming}
              total={sumAmounts(upcoming)}
              balance={balance}
              onCover={
                forBills
                  ? () =>
                      applyBudgetAction.mutate({
                        month,
                        type: 'budget-amount',
                        args: {
                          category: category.id,
                          amount: budgeted + need,
                        },
                      })
                  : undefined
              }
              coverAmount={need}
            />
          </div>
        )}
      </PhoneCard>

      <PhoneCard>
        <LinkRow
          icon="target"
          iconColour={target ? gw.gold : gw.lilac}
          title={target ? t('Target') : t('Set a target')}
          note={
            target
              ? describeTarget(t, format, target)
              : t('How much this should get, and by when')
          }
          data-guide="target-button"
          onClick={() =>
            dispatch(
              pushModal({ modal: { name: 'guapwise-phone-target', options } }),
            )
          }
        />
      </PhoneCard>

      <LatestPayments
        categoryId={category.id}
        month={month}
        onShowAll={showPayments}
      />

      <CategoryAccountsCard category={category} month={month} />
      <NotesCard
        id={monthNoteId(category.id, month)}
        modalName={t('{{name}}: {{month}} note', {
          name: category.name,
          month: monthUtils.format(month, 'MMMM yyyy', locale),
        })}
        title={t('Note for {{month}}', {
          month: monthUtils.format(month, 'MMMM', locale),
        })}
        emptyText={t('Nothing noted for this month.')}
      />
      <div style={{ padding: '0 4px' }}>
        <Description category={category} />
      </div>
    </>
  );
}

function Action({
  icon,
  isAccent = false,
  guide,
  onPress,
  children,
}: {
  icon: PhoneIconName;
  isAccent?: boolean;
  /** The name "Show me" points at it by. */
  guide?: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-guide={guide}
      onClick={onPress}
      className={pressable}
      style={{
        flex: 1,
        minHeight: 66,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        borderRadius: 18,
        fontSize: 14,
        fontWeight: 600,
        background: isAccent ? gw.gold : gw.surface,
        color: isAccent ? gw.onGold : gw.text,
      }}
    >
      <PhoneIcon name={icon} size={21} />
      {children}
    </button>
  );
}

function SumLine({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        gap: 12,
        padding: '6px 0',
        fontSize: 15,
        color: gw.muted,
      }}
    >
      {label}
      <Money size={15} weight={500}>
        {value}
      </Money>
    </div>
  );
}

type LatestPayment = {
  id: string;
  date: string;
  amount: number;
  payeeName: string | null;
  importedPayee: string | null;
  accountName: string | null;
};

const LATEST = 4;

/** The month's last few payments, so a quick look needs no other screen. */
function LatestPayments({
  categoryId,
  month,
  onShowAll,
}: {
  categoryId: string;
  month: string;
  onShowAll: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const locale = useLocale();
  const { data } = useQuery<LatestPayment>(
    () =>
      q('transactions')
        .filter({
          category: categoryId,
          date: {
            $gte: monthUtils.firstDayOfMonth(month),
            $lte: monthUtils.lastDayOfMonth(month),
          },
        })
        .orderBy([{ date: 'desc' }, { amount: 'asc' }])
        .limit(LATEST + 1)
        .select([
          'id',
          'date',
          { amount: { $budgetAmount: '$amount' } },
          { accountName: 'account.name' },
          { payeeName: 'payee.name' },
          { importedPayee: 'imported_payee' },
        ]),
    [categoryId, month],
  );
  if (!data || data.length === 0) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <SectionLabel
        end={
          <button
            type="button"
            onClick={onShowAll}
            className={pressable}
            style={{ color: gw.lilac, padding: '4px 0' }}
          >
            <Trans>See all</Trans>
          </button>
        }
      >
        <Trans>Latest payments</Trans>
      </SectionLabel>
      <PhoneCard>
        {data.slice(0, LATEST).map(row => (
          <div key={row.id} className={phoneRowClass} style={{ minHeight: 56 }}>
            <RowText
              title={row.payeeName || row.importedPayee || t('No payee')}
              note={[
                monthUtils.format(row.date, 'd MMM', locale),
                row.accountName,
              ]
                .filter(Boolean)
                .join(' · ')}
            />
            <Money size={16} colour={row.amount > 0 ? gw.green : gw.text}>
              {format(row.amount, 'financial')}
            </Money>
          </div>
        ))}
      </PhoneCard>
    </div>
  );
}

/** A category's target: what it asks for, and the form to change it. */
export function TargetSheet({ categoryId, month }: PhoneCategoryOptions) {
  const { t } = useTranslation();
  const { data } = useCategories();
  const category = data?.list.find(each => each.id === categoryId);
  if (!category) return null;
  const { label } = splitEmoji(category.name);
  return (
    <PhoneSheet
      name="guapwise-phone-target"
      title={t('Target for {{name}}', { name: label })}
    >
      {() => <TargetCard category={category} month={month} label={label} />}
    </PhoneSheet>
  );
}
