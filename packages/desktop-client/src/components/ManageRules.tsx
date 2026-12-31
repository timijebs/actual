// @ts-strict-ignore
import React, { useEffect, useEffectEvent, useMemo, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgAdd } from '@actual-app/components/icons/v1';
import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { listen, send } from '@actual-app/core/platform/client/connection';
import * as undo from '@actual-app/core/platform/client/undo';
import { q } from '@actual-app/core/shared/query';
import type { NewRuleEntity, RuleEntity } from '@actual-app/core/types/models';

import { useAccountGroups } from '#hooks/useAccountGroups';
import { useAccounts } from '#hooks/useAccounts';
import { useCategories } from '#hooks/useCategories';
import { usePayees } from '#hooks/usePayees';
import { useSchedules } from '#hooks/useSchedules';
import { SelectedProvider, useSelected } from '#hooks/useSelected';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import { EmptyMessage } from './common/EmptyMessage';
import { InfiniteScrollWrapper } from './common/InfiniteScrollWrapper';
import { ManagePage } from './common/ManagePage';
import { Search } from './common/Search';
import { GuideLink } from './guapwise/guides/GuideText';
import { arrangeRules } from './guapwise/rulesList';
import type { RulesOrder, RulesShown } from './guapwise/rulesList';
import { RulesViewBar } from './guapwise/RulesView';
import { RulesHeader } from './rules/RulesHeader';
import { RulesList } from './rules/RulesList';
import { SelectedItemsButton } from './table';

type ManageRulesProps = {
  isModal: boolean;
  payeeId: string | null;
  setLoading?: Dispatch<SetStateAction<boolean>>;
};

export function ManageRules({
  isModal,
  payeeId,
  setLoading = () => {},
}: ManageRulesProps) {
  const { t } = useTranslation();

  const [allRules, setAllRules] = useState<RuleEntity[]>([]);
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState('');
  const dispatch = useDispatch();

  const { schedules = [] } = useSchedules({
    query: useMemo(() => q('schedules').select('*'), []),
  });
  const { data: { list: categories } = { list: [] } } = useCategories();
  const { data: payees } = usePayees();
  const { data: accounts = [] } = useAccounts();
  const { data: accountGroups = [] } = useAccountGroups();
  const filterData = useMemo(
    () => ({
      payees,
      accounts,
      accountGroups,
      schedules,
      categories,
    }),
    [payees, accounts, accountGroups, schedules, categories],
  );

  // GuapWise: the rules of scheduled bills are kept apart from your own
  const [chosenRules, setChosenRules] = useState<RulesShown | null>(null);
  const [order, setOrder] = useState<RulesOrder>('name');
  const view = useMemo(
    () =>
      arrangeRules(allRules, filterData, { filter, shown: chosenRules, order }),
    [allRules, filterData, filter, chosenRules, order],
  );
  const filteredRules = useMemo(
    () => view.rules.slice(0, 100 + page * 50),
    [view, page],
  );

  const selectedInst = useSelected('manage-rules', filteredRules, []);
  const [hoveredRule, setHoveredRule] = useState(null);

  const onSearchChange = (value: string) => {
    setFilter(value);
    setPage(0);
  };

  async function loadRules() {
    setLoading(true);

    let loadedRules = null;
    if (payeeId) {
      loadedRules = await send('payees-get-rules', {
        id: payeeId,
      });
    } else {
      loadedRules = await send('rules-get');
    }

    setAllRules(loadedRules);
    return loadedRules;
  }

  const init = useEffectEvent(() => {
    async function loadData() {
      await loadRules();
      setLoading(false);
    }

    if (payeeId) {
      undo.setUndoState('openModal', { name: 'manage-rules', options: {} });
    }

    void loadData();

    return () => {
      undo.setUndoState('openModal', null);
    };
  });
  useEffect(() => {
    return init();
  }, []);

  // Undo and redo can change rules while the list is open
  const onUndo = useEffectEvent(
    () => void loadRules().then(() => setLoading(false)),
  );
  useEffect(() => listen('undo-event', () => onUndo()), []);

  function loadMore() {
    setPage(page => page + 1);
  }

  const onDeleteSelected = async () => {
    setLoading(true);

    const { someDeletionsFailed } = await send('rule-delete-all', [
      ...selectedInst.items,
    ]);

    if (someDeletionsFailed) {
      alert(
        t('Some rules were not deleted because they are linked to schedules.'),
      );
    }

    await loadRules();
    selectedInst.dispatch({ type: 'select-none' });
    setLoading(false);
  };

  async function onDeleteRule(id: string) {
    setLoading(true);
    await send('rule-delete', id);
    await loadRules();
    setLoading(false);
  }

  const onEditRule = rule => {
    dispatch(
      pushModal({
        modal: {
          name: 'edit-rule',
          options: {
            rule,
            onSave: async () => {
              await loadRules();
              setLoading(false);
            },
          },
        },
      }),
    );
  };

  function onCreateRule() {
    const rule: NewRuleEntity = {
      stage: null,
      conditionsOp: 'and',
      conditions: [
        {
          field: 'payee',
          op: 'is',
          value: payeeId || null,
          type: 'id',
        },
      ],
      actions: [
        {
          op: 'set',
          field: 'category',
          value: null,
          type: 'id',
        },
      ],
    };

    dispatch(
      pushModal({
        modal: {
          name: 'edit-rule',
          options: {
            rule,
            onSave: async () => {
              await loadRules();
              setLoading(false);
            },
          },
        },
      }),
    );
  }

  const onHover = id => {
    setHoveredRule(id);
  };

  return (
    <SelectedProvider instance={selectedInst}>
      <ManagePage
        style={isModal ? { paddingInline: spacing.md } : undefined}
        description={
          <>
            {order === 'run' ? (
              <Trans>
                Rules run from top to bottom, and the last one that fits wins.
              </Trans>
            ) : (
              <Trans>
                When two rules fit the same payment, the more precise one wins.
              </Trans>
            )}{' '}
            <GuideLink to="rules">
              <Trans>How rules work</Trans>
            </GuideLink>
          </>
        }
        actions={
          <Button
            variant="primary"
            data-guide="add-rule"
            onPress={onCreateRule}
          >
            <SvgAdd
              width={10}
              height={10}
              style={{ marginRight: spacing.xs }}
            />
            <Trans>Add new rule</Trans>
          </Button>
        }
        search={
          <Search
            placeholder={t('Filter rules…')}
            width="100%"
            value={filter}
            onChange={onSearchChange}
          />
        }
        selection={
          <SelectedItemsButton<'delete'>
            id="selected-rules"
            name={count =>
              count === 1 ? t('1 rule') : t('{{count}} rules', { count })
            }
            items={[{ name: 'delete', text: t('Delete') }]}
            onSelect={onDeleteSelected}
          />
        }
      >
        {allRules.length > 0 && (
          <RulesViewBar
            shown={view.shown}
            counts={view.counts}
            hasBills={view.hasBills}
            order={order}
            onShow={shown => {
              setChosenRules(shown);
              setPage(0);
            }}
            onOrder={setOrder}
          />
        )}
        <View
          style={{
            ...styles.tableContainer,
            paddingInline: 8,
            backgroundColor: theme.tableBackground,
          }}
        >
          <RulesHeader />
          {filteredRules.length === 0 ? (
            <EmptyMessage>
              {filter ? (
                <Trans>No rule fits your search.</Trans>
              ) : view.shown === 'bills' ? (
                <Trans>
                  None yet. Every scheduled bill gets a rule here by itself.
                </Trans>
              ) : (
                <Trans>
                  No rules yet. A rule can fill in a category or rename a payee
                  for you, each time a payment comes in.
                </Trans>
              )}
            </EmptyMessage>
          ) : (
            <InfiniteScrollWrapper loadMore={loadMore}>
              <RulesList
                rules={filteredRules}
                selectedItems={selectedInst.items}
                hoveredRule={hoveredRule}
                onHover={onHover}
                onEditRule={onEditRule}
                onDeleteRule={rule => onDeleteRule(rule.id)}
              />
            </InfiniteScrollWrapper>
          )}
        </View>
      </ManagePage>
    </SelectedProvider>
  );
}
