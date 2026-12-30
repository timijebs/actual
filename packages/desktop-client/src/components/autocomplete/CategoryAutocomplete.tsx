import React, { Fragment, useMemo } from 'react';
import type {
  ComponentProps,
  ComponentPropsWithoutRef,
  ComponentType,
  CSSProperties,
  ReactElement,
  ReactNode,
  SVGProps,
} from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { SvgSplit } from '@actual-app/components/icons/v0';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { TextOneLine } from '@actual-app/components/text-one-line';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { integerToCurrency } from '@actual-app/core/shared/util';
import type {
  CategoryEntity,
  CategoryGroupEntity,
} from '@actual-app/core/types/models';
import { css, cx } from '@emotion/css';

import { makeAmountFullStyle } from '#components/budget/util';
import { FinancialText } from '#components/FinancialText';
import {
  isUnassignedCategory,
  transactionCategoryName,
} from '#components/guapwise/unassignedCategory';
import { useUnassigned } from '#components/guapwise/useUnassigned';
import { useCategories } from '#hooks/useCategories';
import { useSheetValue } from '#hooks/useSheetValue';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { envelopeBudget, trackingBudget } from '#spreadsheet/bindings';

import { Autocomplete } from './Autocomplete';
import {
  filterCategorySuggestions,
  filterPickerSuggestions,
} from './filterCategorySuggestions';
import { ItemHeader } from './ItemHeader';

type CategoryAutocompleteItem = Omit<CategoryEntity, 'group'> & {
  group?: CategoryGroupEntity;
};

type CategoryListProps = {
  items: CategoryAutocompleteItem[];
  getItemProps?: (arg: {
    item: CategoryAutocompleteItem;
  }) => Partial<ComponentProps<typeof View>>;
  highlightedIndex: number;
  embedded?: boolean;
  footer?: ReactNode;
  renderSplitTransactionButton?: (
    props: ComponentPropsWithoutRef<typeof SplitTransactionButton>,
  ) => ReactElement<typeof SplitTransactionButton>;
  renderCategoryItemGroupHeader?: (
    props: ComponentPropsWithoutRef<typeof ItemHeader>,
  ) => ReactElement<typeof ItemHeader>;
  renderCategoryItem?: (
    props: ComponentPropsWithoutRef<typeof CategoryItem>,
  ) => ReactElement<typeof CategoryItem>;
  showHiddenItems?: boolean;
  showBalances?: boolean;
  /** GuapWise: incoming money first, as "Inflow", and Split at the bottom. */
  inflowFirst?: boolean;
  /** GuapWise: the category that shows as Unassigned, with its amount. */
  unassignedId?: string;
};
function CategoryList({
  items,
  getItemProps,
  highlightedIndex,
  embedded,
  footer,
  renderSplitTransactionButton = defaultRenderSplitTransactionButton,
  renderCategoryItemGroupHeader = defaultRenderCategoryItemGroupHeader,
  renderCategoryItem = defaultRenderCategoryItem,
  showHiddenItems,
  showBalances,
  inflowFirst,
  unassignedId,
}: CategoryListProps) {
  const { t } = useTranslation();
  const splitTransactionIndex = items.findIndex(item => item.id === 'split');
  const splitTransaction =
    splitTransactionIndex === -1
      ? null
      : {
          ...items[splitTransactionIndex],
          highlightedIndex: splitTransactionIndex,
        };
  const categoryItems = items
    .map((item, index) => ({ ...item, highlightedIndex: index }))
    .filter(item => !SPECIAL_ITEMS.includes(item.id));
  // GuapWise: "New category" on top, "Payment/Transfer" beside Split.
  const special = (id: string) => {
    const index = items.findIndex(item => item.id === id);
    if (index === -1) {
      return null;
    }
    const { onClick, ...rest } = getItemProps
      ? getItemProps({ item: items[index] })
      : {};
    return (
      <PickerButton
        key={id}
        {...rest}
        onClick={onClick}
        highlighted={index === highlightedIndex}
        isWide={id === 'new-category'}
      >
        {id === 'new-category' ? (
          <Trans>+ New category</Trans>
        ) : (
          <Trans>Payment/Transfer</Trans>
        )}
      </PickerButton>
    );
  };

  // Rendered where it shows: Downshift numbers the items in the order
  // getItemProps is called.
  const renderSplitButton = () =>
    splitTransaction &&
    (() => {
      const splitButtonProps = getItemProps
        ? getItemProps({ item: splitTransaction })
        : {};
      const { onClick, ...restSplitButtonProps } = splitButtonProps;
      return renderSplitTransactionButton({
        key: 'split',
        ...restSplitButtonProps,
        onClick,
        highlighted: splitTransaction.highlightedIndex === highlightedIndex,
        embedded,
        ...(inflowFirst && {
          style: {
            justifyContent: 'center',
            flex: 1,
            borderRadius: 8,
            fontSize: 13,
            padding: '7px 10px',
            whiteSpace: 'nowrap',
            cursor: 'pointer',
            border: `1px solid ${theme.tableBorder}`,
          },
        }),
      });
    })();

  return (
    <View>
      <View
        style={{
          overflowY: 'auto',
          willChange: 'transform',
          padding: '5px 0',
          ...(!embedded && { maxHeight: inflowFirst ? 320 : 175 }),
        }}
      >
        {!inflowFirst && renderSplitButton()}
        {inflowFirst && special('new-category')}
        {categoryItems.map((item, index) => {
          const group = item.group;

          if (!group) {
            return null;
          }

          const previousGroup = categoryItems[index - 1]?.group;
          const showGroupHeader = previousGroup?.id !== group.id;

          return (
            <Fragment key={item.id}>
              {showGroupHeader &&
                renderCategoryItemGroupHeader({
                  title:
                    inflowFirst && group.is_income
                      ? t('Inflow')
                      : `${group.name}${group.hidden ? ` ${t('(hidden)')}` : ''}`,
                  style: {
                    ...(showHiddenItems &&
                      group.hidden && { color: theme.pageTextSubdued }),
                  },
                })}
              {renderCategoryItem({
                ...(getItemProps ? getItemProps({ item }) : {}),
                item,
                highlighted: highlightedIndex === item.highlightedIndex,
                embedded,
                style: {
                  ...(showHiddenItems &&
                    (item.hidden || group.hidden) && {
                      color: theme.pageTextSubdued,
                    }),
                },
                showBalances,
                asUnassigned: inflowFirst && item.id === unassignedId,
              })}
            </Fragment>
          );
        })}
      </View>
      {inflowFirst && categoryItems.length === 0 && (
        <Text
          style={{
            padding: '2px 14px 6px',
            fontSize: 13,
            color: theme.pageTextSubdued,
          }}
        >
          <Trans>No category has that name.</Trans>
        </Text>
      )}
      {inflowFirst && (
        <View
          style={{
            flexDirection: 'row',
            // In a narrow column the two buttons go below each other
            flexWrap: 'wrap',
            gap: 8,
            padding: '6px 8px 8px',
          }}
        >
          {special('transfer')}
          <View style={{ flex: '1 0 auto' }}>{renderSplitButton()}</View>
        </View>
      )}
      {footer}
    </View>
  );
}

type CategoryAutocompleteProps = ComponentProps<
  typeof Autocomplete<CategoryAutocompleteItem>
> & {
  categoryGroups?: Array<CategoryGroupEntity>;
  showBalances?: boolean;
  showSplitOption?: boolean;
  renderSplitTransactionButton?: (
    props: ComponentPropsWithoutRef<typeof SplitTransactionButton>,
  ) => ReactElement<typeof SplitTransactionButton>;
  renderCategoryItemGroupHeader?: (
    props: ComponentPropsWithoutRef<typeof ItemHeader>,
  ) => ReactElement<typeof ItemHeader>;
  renderCategoryItem?: (
    props: ComponentPropsWithoutRef<typeof CategoryItem>,
  ) => ReactElement<typeof CategoryItem>;
  showHiddenCategories?: boolean;
  /**
   * GuapWise: incoming money ("Inflow", with Unassigned) first and Split at
   * the bottom, the way people coming from other budgeting apps expect.
   */
  inflowFirst?: boolean;
};

export function CategoryAutocomplete({
  categoryGroups,
  showBalances = true,
  showSplitOption,
  embedded,
  closeOnBlur,
  renderSplitTransactionButton,
  renderCategoryItemGroupHeader,
  renderCategoryItem,
  showHiddenCategories,
  inflowFirst,
  ...props
}: CategoryAutocompleteProps) {
  const { t } = useTranslation();
  const { data: { grouped: defaultCategoryGroups } = { grouped: [] } } =
    useCategories();
  const categorySuggestions: CategoryAutocompleteItem[] = useMemo(() => {
    const groups = categoryGroups || defaultCategoryGroups;
    const orderedGroups = inflowFirst
      ? [
          ...groups.filter(group => group.is_income),
          ...groups.filter(group => !group.is_income),
        ]
      : groups;
    const split = showSplitOption
      ? [{ id: 'split', name: '' } as CategoryAutocompleteItem]
      : [];
    const allSuggestions = orderedGroups
      .reduce(
        (list, group) =>
          list.concat(
            (group.categories || [])
              .filter(category => category.group === group.id)
              // GuapWise: starting balances count as Unassigned money, so
              // their category isn't offered separately.
              .filter(
                category =>
                  !inflowFirst ||
                  !group.is_income ||
                  !isStartingBalances(category.name),
              )
              .map(category => ({
                ...category,
                // Found by typing what the list and the register call it
                ...(inflowFirst && {
                  name: transactionCategoryName(category, t),
                }),
                group,
              })),
          ),
        inflowFirst
          ? [{ id: 'new-category', name: '' } as CategoryAutocompleteItem]
          : split,
      )
      .concat(
        inflowFirst
          ? [{ id: 'transfer', name: '' } as CategoryAutocompleteItem, ...split]
          : [],
      );

    if (!showHiddenCategories) {
      return allSuggestions.filter(
        suggestion =>
          suggestion.id === 'split' ||
          (!suggestion.hidden && !suggestion.group?.hidden),
      );
    }

    return allSuggestions;
  }, [
    categoryGroups,
    defaultCategoryGroups,
    showSplitOption,
    showHiddenCategories,
    inflowFirst,
    t,
  ]);
  const unassignedId = (categoryGroups || defaultCategoryGroups)
    .flatMap(group => group.categories ?? [])
    .find(isUnassignedCategory)?.id;

  return (
    <Autocomplete
      strict
      highlightFirst
      embedded={embedded}
      closeOnBlur={closeOnBlur}
      getHighlightedIndex={suggestions => {
        if (suggestions.length === 0) {
          return null;
        }
        // Highlight the first category, not a button.
        const index = suggestions.findIndex(
          item => !SPECIAL_ITEMS.includes(item.id),
        );
        return index === -1 ? null : index;
      }}
      filterSuggestions={
        inflowFirst ? filterPickerSuggestions : filterCategorySuggestions
      }
      suggestions={categorySuggestions}
      renderItems={(items, getItemProps, highlightedIndex) => (
        <CategoryList
          items={items}
          embedded={embedded}
          getItemProps={getItemProps}
          highlightedIndex={highlightedIndex}
          renderSplitTransactionButton={renderSplitTransactionButton}
          renderCategoryItemGroupHeader={renderCategoryItemGroupHeader}
          renderCategoryItem={renderCategoryItem}
          showHiddenItems={showHiddenCategories}
          showBalances={showBalances}
          inflowFirst={inflowFirst}
          unassignedId={unassignedId}
        />
      )}
      {...props}
    />
  );
}

function defaultRenderCategoryItemGroupHeader(
  props: ComponentPropsWithoutRef<typeof ItemHeader>,
): ReactElement<typeof ItemHeader> {
  return <ItemHeader {...props} type="category" />;
}

type SplitTransactionButtonProps = ComponentPropsWithoutRef<typeof View> & {
  Icon?: ComponentType<SVGProps<SVGElement>>;
  highlighted?: boolean;
  embedded?: boolean;
  style?: CSSProperties;
};

function SplitTransactionButton({
  Icon,
  highlighted,
  embedded,
  style,
  ...props
}: SplitTransactionButtonProps) {
  return (
    <View
      // Downshift calls `setTimeout(..., 250)` in the `onMouseMove`
      // event handler they set on this element. When this code runs
      // in WebKit on touch-enabled devices, taps on this element end
      // up not triggering the `onClick` event (and therefore delaying
      // response to user input) until after the `setTimeout` callback
      // finishes executing. This is caused by content observation code
      // that implements various strategies to prevent the user from
      // accidentally clicking content that changed as a result of code
      // run in the `onMouseMove` event.
      //
      // Long story short, we don't want any delay here between the user
      // tapping and the resulting action being performed. It turns out
      // there's some "fast path" logic that can be triggered in various
      // ways to force WebKit to bail on the content observation process.
      // One of those ways is setting `role="button"` (or a number of
      // other aria roles) on the element, which is what we're doing here.
      //
      // ref:
      // * https://github.com/WebKit/WebKit/blob/447d90b0c52b2951a69df78f06bb5e6b10262f4b/LayoutTests/fast/events/touch/ios/content-observation/400ms-hover-intent.html
      // * https://github.com/WebKit/WebKit/blob/58956cf59ba01267644b5e8fe766efa7aa6f0c5c/Source/WebCore/page/ios/ContentChangeObserver.cpp
      // * https://github.com/WebKit/WebKit/blob/58956cf59ba01267644b5e8fe766efa7aa6f0c5c/Source/WebKit/WebProcess/WebPage/ios/WebPageIOS.mm#L783
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="button"
      style={{
        backgroundColor: highlighted
          ? theme.menuAutoCompleteBackgroundHover
          : 'transparent',
        borderRadius: embedded ? 4 : 0,
        flexShrink: 0,
        flexDirection: 'row',
        alignItems: 'center',
        fontSize: 11,
        fontWeight: 500,
        color: theme.noticeTextMenu,
        padding: '6px 8px',
        ':active': {
          // oxlint-disable-next-line actual/no-color-literals
          backgroundColor: 'rgba(100, 100, 100, .25)',
        },
        ...style,
      }}
      data-testid="split-transaction-button"
      {...props}
    >
      <Text style={{ lineHeight: 0 }}>
        {Icon ? (
          <Icon style={{ marginRight: 5 }} />
        ) : (
          <SvgSplit width={10} height={10} style={{ marginRight: 5 }} />
        )}
      </Text>
      <Trans>Split Transaction</Trans>
    </View>
  );
}

function defaultRenderSplitTransactionButton(
  props: SplitTransactionButtonProps,
): ReactElement<typeof SplitTransactionButton> {
  return <SplitTransactionButton {...props} />;
}

type CategoryItemProps = {
  item: CategoryAutocompleteItem;
  className?: string;
  style?: CSSProperties;
  highlighted?: boolean;
  embedded?: boolean;
  showBalances?: boolean;
  /** GuapWise: the main income category, shown as "Unassigned". */
  asUnassigned?: boolean;
};

function CategoryItem({
  item,
  className,
  style,
  highlighted,
  embedded,
  showBalances,
  asUnassigned,
  ...props
}: CategoryItemProps) {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const narrowStyle = isNarrowWidth
    ? {
        ...styles.mobileMenuItem,
        borderRadius: 0,
        borderTop: `1px solid ${theme.pillBorder}`,
      }
    : {};
  const [budgetType = 'envelope'] = useSyncedPref('budgetType');

  const balanceBinding =
    budgetType === 'envelope'
      ? envelopeBudget.catBalance(item.id)
      : trackingBudget.catBalance(item.id);
  const balance = useSheetValue<
    'envelope-budget' | 'tracking-budget',
    typeof balanceBinding
  >(balanceBinding);

  const isToBudgetItem = item.id === 'to-budget' || !!asUnassigned;

  return (
    <button
      type="button"
      style={style}
      // See comment above.
      className={cx(
        className,
        css({
          backgroundColor: highlighted
            ? theme.menuAutoCompleteBackgroundHover
            : 'transparent',
          color: highlighted
            ? theme.menuAutoCompleteItemTextHover
            : theme.menuAutoCompleteItemText,
          // GuapWise: room between the amounts and the list's edges.
          padding: '5px 14px 5px 22px',
          borderRadius: embedded ? 4 : 0,
          border: 'none',
          font: 'inherit',
          ...narrowStyle,
        }),
      )}
      data-testid={`${item.name}-category-item`}
      data-highlighted={highlighted || undefined}
      {...props}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <TextOneLine>
          {asUnassigned ? t('Unassigned') : item.name}
          {item.hidden || item.group?.hidden ? ' ' + t('(hidden)') : ''}
        </TextOneLine>
        {showBalances &&
          (isToBudgetItem ? (
            <UnassignedAmount />
          ) : (
            balance != null && <ItemAmount amount={balance} />
          ))}
      </View>
    </button>
  );
}

function UnassignedAmount() {
  return <ItemAmount amount={useUnassigned() ?? 0} />;
}

function ItemAmount({ amount }: { amount: number }) {
  return (
    <TextOneLine
      style={{
        marginLeft: 5,
        flexShrink: 0,
        ...makeAmountFullStyle(amount, {
          positiveColor: theme.noticeTextMenu,
          negativeColor: theme.errorTextMenu,
          zeroColor: 'inherit',
        }),
      }}
    >
      {' '}
      <FinancialText>{integerToCurrency(amount)}</FinancialText>
    </TextOneLine>
  );
}

function defaultRenderCategoryItem(
  props: ComponentPropsWithoutRef<typeof CategoryItem>,
): ReactElement<typeof CategoryItem> {
  return <CategoryItem {...props} />;
}

function isStartingBalances(name: string) {
  return name.trim().toLowerCase() === 'starting balances';
}

/** Picker entries that are buttons rather than categories. */
const SPECIAL_ITEMS = ['split', 'new-category', 'transfer'];

function PickerButton({
  highlighted,
  isWide,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof View> & {
  highlighted?: boolean;
  isWide?: boolean;
}) {
  return (
    <View
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="button"
      style={{
        flex: isWide ? undefined : '1 0 auto',
        // Inside the scrolling list it keeps its height.
        flexShrink: 0,
        justifyContent: 'center',
        whiteSpace: 'nowrap',
        margin: isWide ? '2px 8px 6px' : 0,
        padding: '7px 10px',
        borderRadius: 8,
        border: `1px solid ${theme.tableBorder}`,
        alignItems: 'center',
        fontSize: 13,
        fontWeight: 500,
        cursor: 'pointer',
        color: theme.noticeTextMenu,
        backgroundColor: highlighted
          ? theme.menuAutoCompleteBackgroundHover
          : 'transparent',
      }}
      {...props}
    >
      {children}
    </View>
  );
}
