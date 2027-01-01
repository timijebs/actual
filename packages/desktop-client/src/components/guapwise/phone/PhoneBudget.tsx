import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { AnimatedLoading } from '@actual-app/components/icons/AnimatedLoading';
import * as monthUtils from '@actual-app/core/shared/months';
import type {
  CategoryEntity,
  CategoryGroupEntity,
} from '@actual-app/core/types/models';
import { css } from '@emotion/css';
import { useQuery } from '@tanstack/react-query';

import { sync } from '#app/appSlice';
import { budgetBoundsQueries, useBudgetActions } from '#budget';
import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { clampMonth } from '#components/budget/MonthsContext';
import { prewarmMonth } from '#components/budget/util';
import { BackupBanner } from '#components/guapwise/BackupBanner';
import { BankLinkBanner } from '#components/guapwise/BankLinkBanner';
import { categoryHint, hintColours } from '#components/guapwise/categoryHint';
import {
  ExchangeBanner,
  ExchangeRatesLine,
} from '#components/guapwise/ExchangeRates';
import { DemoCard } from '#components/guapwise/guides/DemoTour';
import { FirstMonthCard } from '#components/guapwise/guides/FirstMonthCard';
import { ImportCheckCard } from '#components/guapwise/ImportCheckCard';
import { InstallBanner } from '#components/guapwise/InstallBanner';
import { spentText } from '#components/guapwise/PlanTable';
import { matchesFilter, splitEmoji } from '#components/guapwise/planUtils';
import type { PlanFilter } from '#components/guapwise/planUtils';
import { AddressBanner } from '#components/guapwise/sync/AddressBanner';
import { gw, noticesClass } from '#components/guapwise/tokens';
import { useUnassigned } from '#components/guapwise/useUnassigned';
import { MOBILE_NAV_SPACE } from '#components/mobile/MobileNavTabs';
import { PullToRefresh } from '#components/mobile/PullToRefresh';
import { MobilePageHeader, Page } from '#components/Page';
import { useAccounts } from '#hooks/useAccounts';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useLocale } from '#hooks/useLocale';
import { useLocalPref } from '#hooks/useLocalPref';
import { useNavigate } from '#hooks/useNavigate';
import { SheetNameProvider } from '#hooks/useSheetName';
import { useSheetValue } from '#hooks/useSheetValue';
import { useSpreadsheet } from '#hooks/useSpreadsheet';
import { pushModal } from '#modals/modalsSlice';
import type { Modal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';
import { envelopeBudget, uncategorizedCount } from '#spreadsheet/bindings';

import { EditCategories } from './EditCategories';
import { PhoneIcon } from './icons';
import { MonthStrip, ownSwipe, useMonthSwipe } from './MonthSwipe';
import {
  CategoryRing,
  chipRow,
  LinkRow,
  Money,
  PAGE_SIDE,
  PhoneCard,
  PhoneChip,
  pressable,
  RowText,
  SectionLabel,
} from './ui';
import { useBudgetNumbers } from './useBudgetNumbers';
import type { CategoryMonth } from './useBudgetNumbers';
import { useCategoryMenus } from './useCategoryMenus';

/**
 * The Budget on a phone: what is left to assign, then every category with
 * what it has. A tap on a category opens it, a tap on its amount changes
 * what it gets.
 */
export function PhoneBudget() {
  const { t } = useTranslation();
  const locale = useLocale();
  const { width } = useResponsive();
  const dispatch = useDispatch();
  const spreadsheet = useSpreadsheet();
  const currentMonth = monthUtils.currentMonth();
  const [monthPref = currentMonth, setMonthPref] =
    useLocalPref('budget.startMonth');
  const { data: bounds } = useQuery(budgetBoundsQueries.bounds());
  const { data: categories } = useCategories();
  // The month on the screen changes once its numbers are ready
  const [month, setMonth] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const wanted = bounds ? clampMonth(monthPref, bounds) : null;
  const start = bounds?.start ?? '';
  const end = bounds?.end ?? '';
  const { titleRef, pageRef, titleSwipe, pageSwipe } = useMonthSwipe({
    month,
    start,
    end,
    onChange: setMonthPref,
  });

  useEffect(() => {
    if (!wanted) return;
    let isCurrent = true;
    void prewarmMonth('envelope', spreadsheet, wanted).then(() => {
      if (!isCurrent) return;
      setMonth(wanted);
      // The months beside it, so that a swipe finds them ready
      for (const step of [1, -1]) {
        const beside = monthUtils.addMonths(wanted, step);
        if (beside >= start && beside <= end) {
          void prewarmMonth('envelope', spreadsheet, beside);
        }
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [spreadsheet, wanted, start, end]);

  if (!month || !bounds || !categories) {
    return (
      <div style={{ flex: 1, display: 'grid', placeItems: 'center' }}>
        <AnimatedLoading width={25} height={25} />
      </div>
    );
  }

  if (isEditing) {
    return (
      <EditCategories
        groups={categories.grouped}
        onDone={() => setIsEditing(false)}
      />
    );
  }

  const isThisYear = month.slice(0, 4) === currentMonth.slice(0, 4);
  const longName = monthUtils.format(month, 'MMMM', locale);
  // The whole name where it fits beside its neighbours, Undo, Redo and Help
  const isRoomy = longName.length * 14.5 + 26 <= width - 272;
  const name = isThisYear
    ? isRoomy
      ? longName
      : monthUtils.format(month, 'MMM', locale)
    : monthUtils.format(month, 'MMM yyyy', locale);

  return (
    <Page
      padding={0}
      header={
        <MobilePageHeader
          swipe={titleSwipe}
          title={
            <MonthStrip
              ref={titleRef}
              month={month}
              start={start}
              end={end}
              onChange={setMonthPref}
            >
              <button
                type="button"
                data-month={month}
                aria-label={t('{{month}}: choose a month and more', {
                  month: monthUtils.format(month, 'MMMM yyyy', locale),
                })}
                onClick={() =>
                  dispatch(
                    pushModal({
                      modal: {
                        name: 'guapwise-phone-month',
                        options: {
                          month,
                          onEditOrder: () => setIsEditing(true),
                        },
                      },
                    }),
                  )
                }
                className={pressable}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  flexShrink: 0,
                  fontSize: 'min(25px, 6.2vw)',
                  whiteSpace: 'nowrap',
                }}
              >
                {name}
                <span style={{ color: gw.muted }}>
                  <PhoneIcon name="down" size={20} weight={2.4} />
                </span>
              </button>
            </MonthStrip>
          }
        />
      }
    >
      <SheetNameProvider name={monthUtils.sheetForMonth(month)}>
        <PullToRefresh
          onRefresh={async () => {
            await dispatch(sync());
          }}
        >
          {/* Sideways belongs to the months */}
          <div {...pageSwipe} style={{ touchAction: 'pan-y' }}>
            <div
              ref={pageRef}
              data-testid="budget-table"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                minHeight: '100vh',
                boxSizing: 'border-box',
                padding: `4px ${PAGE_SIDE}px ${MOBILE_NAV_SPACE}`,
                background: gw.page,
                color: gw.text,
                fontFamily: gw.font,
              }}
            >
              <UnassignedCard month={month} />
              <Notices />
              <CategoryGroups
                month={month}
                groups={categories.grouped}
                onEdit={() => setIsEditing(true)}
              />
            </div>
          </div>
        </PullToRefresh>
      </SheetNameProvider>
    </Page>
  );
}

/** The one number that matters most, and the month's three totals. */
function UnassignedCard({ month }: { month: string }) {
  const { t } = useTranslation();
  const format = useFormat();
  const dispatch = useDispatch();
  const applyBudgetAction = useBudgetActions();
  const unassigned = useUnassigned() ?? 0;
  const assigned = -(useEnvelopeSheetValue(envelopeBudget.totalBudgeted) ?? 0);
  const spent = useEnvelopeSheetValue(envelopeBudget.totalSpent) ?? 0;
  const available = useEnvelopeSheetValue(envelopeBudget.totalBalance) ?? 0;
  const open = (modal: Modal) => dispatch(pushModal({ modal }));
  const isOver = unassigned < 0;
  // Without accounts there is no money to assign yet, which is not the same
  // as being done
  const { data: accounts } = useAccounts();
  const isEmpty = unassigned === 0 && accounts?.length === 0;
  // The whole card says how things stand: red for too much given out, green
  // for money to give, and plain once everything has its purpose.
  const look = isOver
    ? { background: gw.overBg, line: gw.overButton }
    : unassigned > 0
      ? { background: gw.readyBg, line: gw.readyButton }
      : null;
  const words = look ? gw.white : gw.muted;
  const amount = format(unassigned, 'financial');
  const totals = [
    { label: t('Assigned'), amount: format(assigned, 'financial') },
    { label: t('Spent'), amount: spentText(format, spent) },
    { label: t('Available'), amount: format(available, 'financial') },
  ];

  return (
    <PhoneCard
      data-guide="unassigned"
      style={{
        padding: 18,
        borderRadius: 24,
        background: look?.background ?? gw.surface,
        color: look ? gw.white : gw.text,
        transition: 'background 250ms',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button
          type="button"
          onClick={() =>
            open({
              name: 'envelope-budget-summary',
              options: {
                month,
                onBudgetAction: async (each, type, args) => {
                  applyBudgetAction.mutate({
                    month: each,
                    type,
                    args,
                  } as Parameters<typeof applyBudgetAction.mutate>[0]);
                },
              },
            })
          }
          className={pressable}
          style={{ flex: 1, minWidth: 0 }}
        >
          <span
            style={{
              display: 'block',
              fontSize: 14,
              fontWeight: 500,
              color: words,
            }}
          >
            {isOver ? (
              <Trans>Assigned too much</Trans>
            ) : isEmpty ? (
              <Trans>No money here yet</Trans>
            ) : unassigned === 0 ? (
              <Trans>Everything is assigned</Trans>
            ) : (
              <Trans>Unassigned</Trans>
            )}
          </span>{' '}
          <Money
            weight={700}
            colour={look ? gw.white : gw.text}
            style={{
              // As big as fits beside the button, whatever the amount
              fontSize: `clamp(18px, calc((100vw - 215px) / ${amount.length * 0.56}), 36px)`,
              letterSpacing: '-0.02em',
              lineHeight: 1.2,
            }}
          >
            {amount}
          </Money>
        </button>
        {unassigned > 0 && (
          <HeroButton
            onPress={() =>
              open({ name: 'guapwise-mobile-quick-fill', options: { month } })
            }
          >
            <PhoneIcon name="bolt" size={18} />
            <Trans>Quick fill</Trans>
          </HeroButton>
        )}
        {isOver && (
          <HeroButton
            onPress={() =>
              open({
                name: 'guapwise-phone-move',
                options: { categoryId: null, month },
              })
            }
          >
            <Trans>Fix it</Trans>
          </HeroButton>
        )}
        {isEmpty && (
          <HeroButton
            onPress={() => open({ name: 'add-account', options: {} })}
          >
            <Trans>Add account</Trans>
          </HeroButton>
        )}
        {unassigned === 0 && !isEmpty && (
          <span
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 40,
              height: 40,
              borderRadius: 14,
              background: gw.greenSoft,
              color: gw.green,
            }}
          >
            <PhoneIcon name="check" size={20} weight={2.6} />
          </span>
        )}
      </div>
      <dl
        style={{
          display: 'flex',
          gap: 8,
          margin: '14px 0 0',
          paddingTop: 12,
          borderTop: `1px solid ${look?.line ?? gw.surfaceRaised}`,
        }}
      >
        {totals.map(({ label, amount: total }) => (
          <div key={label} style={{ flex: '1 1 auto', minWidth: 0 }}>
            <dt style={{ fontSize: 13, color: words }}>{label}</dt>
            <dd style={{ margin: '2px 0 0' }}>
              {/* All three in one size, small enough for the longest */}
              <Money
                size={totals.some(each => each.amount.length > 10) ? 13.5 : 15}
              >
                {total}
              </Money>
            </dd>
          </div>
        ))}
      </dl>
      <ExchangeRatesLine
        month={month}
        isPhone
        colour={words}
        line={look?.line ?? gw.surfaceRaised}
      />
    </PhoneCard>
  );
}

function HeroButton({
  onPress,
  children,
}: {
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={pressable}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        flexShrink: 0,
        height: 48,
        padding: '0 16px 0 13px',
        borderRadius: 16,
        background: gw.gold,
        color: gw.onGold,
        fontSize: 15,
        fontWeight: 700,
      }}
    >
      {children}
    </button>
  );
}

function Notices() {
  const navigate = useNavigate();
  const count = useSheetValue(uncategorizedCount()) ?? 0;
  return (
    <div className={noticesClass}>
      <DemoCard />
      {count > 0 && (
        <PhoneCard>
          <LinkRow
            icon="tag"
            title={
              count === 1 ? (
                <Trans>1 payment has no category</Trans>
              ) : (
                <Trans>{{ number: count }} payments have no category</Trans>
              )
            }
            onClick={() => navigate('/categories/uncategorized')}
          />
        </PhoneCard>
      )}
      <ExchangeBanner compact />
      <AddressBanner compact />
      <BankLinkBanner />
      <ImportCheckCard />
      <FirstMonthCard />
      <BackupBanner compact />
      <InstallBanner compact />
    </div>
  );
}

function CategoryGroups({
  month,
  groups,
  onEdit,
}: {
  month: string;
  groups: CategoryGroupEntity[];
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const { addCategory, addGroup } = useCategoryMenus();
  const [filter, setFilter] = useState<PlanFilter>('all');
  const [collapsed = [], setCollapsed] = useLocalPref('budget.collapsed');
  const [showHidden = false] = useLocalPref('budget.showHiddenCategories');

  // Income has its own place in Insights, as on the laptop
  const shown = groups
    .filter(group => !group.is_income && (showHidden || !group.hidden))
    .map(group => ({
      ...group,
      categories: (group.categories ?? []).filter(
        category => showHidden || !category.hidden,
      ),
    }));
  const all = shown.flatMap(group => group.categories);
  const months = useBudgetNumbers(month, all);
  const matches = (category: CategoryEntity, by: PlanFilter) => {
    if (by === 'all') return true;
    const data = months.get(category.id);
    return data ? matchesFilter(by, data.status, data.numbers) : false;
  };

  const filters = (
    [
      ['overspent', t('Overspent'), gw.red],
      ['underfunded', t('Needs money'), gw.gold],
      ['available', t('Has money'), gw.text],
      ['overfunded', t('Over target'), gw.text],
      ['snoozed', t('Paused'), gw.text],
    ] satisfies Array<[PlanFilter, string, string]>
  )
    .map(([id, label, colour]) => ({
      id,
      label,
      colour,
      count: all.filter(category => matches(category, id)).length,
    }))
    // A filter that would show nothing only takes up room
    .filter(each => each.count > 0 || each.id === filter);

  const visible = shown
    .map(group => ({
      ...group,
      isOpen: filter !== 'all' || !collapsed.includes(group.id),
      total: group.categories.reduce(
        (sum, each) => sum + (months.get(each.id)?.numbers.balance ?? 0),
        0,
      ),
      categories: group.categories.filter(each => matches(each, filter)),
    }))
    .filter(group => filter === 'all' || group.categories.length > 0);
  const order = visible.flatMap(group =>
    group.categories.map(category => category.id),
  );

  return (
    <>
      <div
        {...ownSwipe}
        className={chipRow}
        // Nothing to narrow down yet in a new budget
        style={{ display: filters.length === 0 ? 'none' : undefined }}
        data-guide="filters"
        role="group"
        aria-label={t('Filter categories')}
      >
        <PhoneChip
          isOn={filter === 'all'}
          aria-pressed={filter === 'all'}
          onClick={() => setFilter('all')}
        >
          <Trans>All</Trans>
        </PhoneChip>
        {filters.map(({ id, label, colour, count }) => (
          <PhoneChip
            key={id}
            isOn={filter === id}
            aria-pressed={filter === id}
            onClick={() => setFilter(filter === id ? 'all' : id)}
          >
            {label}{' '}
            <span style={{ color: filter === id ? gw.onGold : colour }}>
              {count}
            </span>
          </PhoneChip>
        ))}
      </div>

      {visible.map((group, index) => (
        <section
          key={group.id}
          aria-label={group.name}
          style={{
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            marginTop: index === 0 ? 0 : 6,
          }}
        >
          <button
            type="button"
            aria-expanded={group.isOpen}
            onClick={() =>
              setCollapsed(
                collapsed.includes(group.id)
                  ? collapsed.filter(id => id !== group.id)
                  : [...collapsed, group.id],
              )
            }
            className={pressable}
            style={{ minHeight: 30 }}
          >
            <SectionLabel
              end={
                <Money
                  size={14}
                  weight={500}
                  colour={group.total < 0 ? gw.red : gw.muted}
                >
                  {format(group.total, 'financial')}
                </Money>
              }
            >
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {group.name}
                </span>
                <span
                  style={{
                    transform: group.isOpen ? undefined : 'rotate(-90deg)',
                    transition: 'transform 120ms',
                  }}
                >
                  <PhoneIcon name="down" size={15} weight={2.4} />
                </span>
              </span>
            </SectionLabel>
          </button>
          {group.isOpen && (
            <PhoneCard style={{ padding: '4px 14px' }}>
              {group.categories.map(category => {
                const data = months.get(category.id);
                return (
                  data && (
                    <CategoryRow
                      key={category.id}
                      category={category}
                      month={month}
                      data={data}
                      order={order}
                      isHidden={!!category.hidden || !!group.hidden}
                    />
                  )
                );
              })}
              {group.categories.length === 0 && (
                <LinkRow
                  icon="plus"
                  title={t('Add a category')}
                  onClick={() => addCategory(group.id)}
                />
              )}
            </PhoneCard>
          )}
        </section>
      ))}

      {shown.length === 0 && (
        <PhoneCard>
          <LinkRow
            icon="plus"
            title={t('Add a group')}
            note={t('Such as Bills, Everyday or Savings')}
            onClick={addGroup}
          />
        </PhoneCard>
      )}

      {filter === 'all' && shown.length > 0 && (
        <button
          type="button"
          onClick={onEdit}
          className={pressable}
          style={{
            alignSelf: 'center',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            minHeight: 44,
            padding: '0 16px',
            color: gw.muted,
            fontSize: 14,
            fontWeight: 600,
          }}
        >
          <PhoneIcon name="pencil" size={17} />
          <Trans>Edit categories</Trans>
        </button>
      )}
    </>
  );
}

const rowClass = css({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  minHeight: 68,
  '&:not(:last-child)': { borderBottom: `1px solid ${gw.surfaceRaised}` },
});

function CategoryRow({
  category,
  month,
  data: { numbers, status, progress, upcoming },
  order,
  isHidden,
}: {
  category: CategoryEntity;
  month: string;
  data: CategoryMonth;
  order: string[];
  isHidden: boolean;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const dispatch = useDispatch();
  const { emoji, label } = splitEmoji(category.name);
  const { text, tone } = categoryHint(t, format, numbers, upcoming, month);
  const available = format(numbers.balance, 'financial');
  const options = { categoryId: category.id, month };

  return (
    <div
      className={rowClass}
      data-testid="category-row"
      style={{ opacity: isHidden ? 0.55 : 1 }}
    >
      <button
        type="button"
        data-guide="category-name"
        data-overspent={numbers.balance < 0}
        aria-label={t('Open {{name}}', { name: label })}
        onClick={() =>
          dispatch(
            pushModal({
              modal: { name: 'guapwise-mobile-category', options },
            }),
          )
        }
        className={pressable}
        style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '10px 0',
        }}
      >
        <CategoryRing
          emoji={emoji}
          label={label}
          status={status}
          progress={progress}
        />
        <RowText
          title={label}
          note={
            text && (
              <Money size={13} weight={400} colour={hintColours[tone]}>
                {text}
              </Money>
            )
          }
        />
      </button>
      <button
        type="button"
        data-guide="available"
        data-overspent={numbers.balance < 0}
        aria-label={t('{{name}}: {{amount}} available. Assign', {
          name: label,
          amount: available,
        })}
        onClick={() =>
          dispatch(
            pushModal({
              modal: {
                name: 'guapwise-phone-assign',
                options: { ...options, order },
              },
            }),
          )
        }
        className={pressable}
        style={{
          flexShrink: 0,
          minHeight: 44,
          margin: '0 -8px 0 0',
          padding: '0 8px',
        }}
      >
        <Money
          size={available.length > 11 ? 15 : 17}
          colour={
            numbers.balance < 0
              ? gw.red
              : numbers.balance === 0
                ? gw.muted
                : gw.text
          }
        >
          {available}
        </Money>
      </button>
    </div>
  );
}
