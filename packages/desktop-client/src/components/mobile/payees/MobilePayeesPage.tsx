import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

import { Button } from '@actual-app/components/button';
import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import { getNormalisedString } from '@actual-app/core/shared/normalisation';
import type { PayeeEntity, RuleEntity } from '@actual-app/core/types/models';
import { useQueryClient } from '@tanstack/react-query';

import { Search } from '#components/common/Search';
import { DuplicatePayeesBar } from '#components/guapwise/DuplicatePayees';
import { gw } from '#components/guapwise/tokens';
import { withFilterParam } from '#components/mobile/utils';
import { MobilePageHeader, Page } from '#components/Page';
import { SettingsBackButton } from '#components/settings/SettingsBackButton';
import { useNavigate } from '#hooks/useNavigate';
import { usePayeeRuleCounts } from '#hooks/usePayeeRuleCounts';
import { usePayees } from '#hooks/usePayees';
import { useUndo } from '#hooks/useUndo';
import { useUrlParam } from '#hooks/useUrlParam';
import { pushModal } from '#modals/modalsSlice';
import { addNotification } from '#notifications/notificationsSlice';
import { payeeQueries } from '#payees';
import { useDispatch } from '#redux';

import { PayeesList } from './PayeesList';

export function MobilePayeesPage() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: payees = [], isPending } = usePayees();
  const { showUndoNotification } = useUndo();
  // Keep the filter in the URL so it is restored when navigating back from a
  // payee. Local state drives rendering because URL updates are applied in a
  // React transition, which would let the list lag behind what was typed.
  const [filterParam, setFilterParam] = useUrlParam('filter');
  const [filter, setFilter] = useState(filterParam ?? '');

  // A query-only navigation can change the filter param while this page stays
  // mounted, which would leave the local state (and the list) stale.
  useEffect(() => {
    setFilter(filterParam ?? '');
  }, [filterParam]);

  const { data: ruleCounts = new Map(), isPending: isRuleCountsLoading } =
    usePayeeRuleCounts();

  // GuapWise: the names ticked to merge, or null when not merging. They stay
  // ticked while the search changes, so far apart names can be found.
  const [ticked, setTicked] = useState<ReadonlySet<string> | null>(null);
  const isMerging = ticked !== null;
  const queryClient = useQueryClient();

  const filteredPayees: PayeeEntity[] = useMemo(() => {
    // Accounts are in the list too, and can't be merged
    const usable = isMerging ? payees.filter(p => !p.transfer_acct) : payees;
    if (!filter) return usable;
    const norm = getNormalisedString(filter);
    return usable.filter(p => getNormalisedString(p.name).includes(norm));
  }, [payees, filter, isMerging]);

  function toggleTick(id: string) {
    const next = new Set(ticked);
    if (!next.delete(id)) {
      next.add(id);
    }
    setTicked(next);
  }

  function handleMerge() {
    if (!ticked || ticked.size < 2) {
      return;
    }
    dispatch(
      pushModal({
        modal: {
          name: 'confirm-payees-merge',
          options: {
            payeeIds: [...ticked],
            onConfirm: async choice => {
              const kept = payees.find(p => p.id === choice.targetId);
              await send('payees-merge', choice);
              setTicked(null);
              await queryClient.invalidateQueries({
                queryKey: payeeQueries.lists(),
              });
              showUndoNotification({
                message: t('Merged into {{name}}', { name: kept?.name }),
              });
            },
          },
        },
      }),
    );
  }

  const onSearchChange = useCallback(
    (value: string) => {
      setFilter(value);
      setFilterParam(value, { replace: true });
    },
    [setFilterParam],
  );

  const handlePayeePress = useCallback(
    (payee: PayeeEntity) => {
      void navigate(
        `/payees/${payee.id}${withFilterParam(location.search, filter)}`,
      );
    },
    [navigate, location.search, filter],
  );

  const handlePayeeRuleAction = useCallback(
    async (payee: PayeeEntity) => {
      // View associated rules for the payee
      if ((ruleCounts.get(payee.id) ?? 0) > 0) {
        try {
          const associatedRules: RuleEntity[] = await send('payees-get-rules', {
            id: payee.id,
          });
          const ruleIds = associatedRules.map(rule => rule.id).join(',');
          void navigate(`/settings/rules?visible-rules=${ruleIds}`);
          return;
        } catch (error) {
          console.error('Failed to fetch payee rules:', error);
          // Fallback to general rules page
          void navigate('/settings/rules');
          return;
        }
      }

      // Create a new rule for the payee
      void navigate('/rules/new', {
        state: {
          rule: {
            conditions: [
              {
                field: 'payee',
                op: 'is',
                value: payee.id,
                type: 'id',
              },
            ],
          },
        },
      });
    },
    [navigate, ruleCounts],
  );

  const handlePayeeDelete = useCallback(
    async (payee: PayeeEntity) => {
      try {
        await send('payees-batch-change', { deleted: [{ id: payee.id }] });
        showUndoNotification({
          message: t('Payee "{{name}}" deleted successfully', {
            name: payee.name,
          }),
        });
      } catch (error) {
        console.error('Failed to delete payee:', error);
        dispatch(
          addNotification({
            notification: {
              type: 'error',
              message: t('Failed to delete payee. Please try again.'),
            },
          }),
        );
      }
    },
    [dispatch, showUndoNotification, t],
  );

  return (
    <Page
      header={
        <MobilePageHeader
          title={t('Payees')}
          leftContent={isMerging ? null : <SettingsBackButton />}
          rightContent={
            <Button
              variant="bare"
              data-guide="merge-payees"
              onPress={() => setTicked(isMerging ? null : new Set())}
              style={{ fontSize: 15 }}
            >
              {isMerging ? <Trans>Cancel</Trans> : <Trans>Merge</Trans>}
            </Button>
          }
        />
      }
      padding={0}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: theme.mobilePageBackground,
          padding: 10,
          width: '100%',
          borderBottomWidth: 2,
          borderBottomStyle: 'solid',
          borderBottomColor: theme.tableBorder,
        }}
      >
        <Search
          placeholder={t('Filter payees…')}
          value={filter}
          onChange={onSearchChange}
          width="100%"
          height={styles.mobileMinHeight}
          style={{
            backgroundColor: theme.tableBackground,
            borderColor: theme.formInputBorder,
          }}
        />
      </View>
      {!isMerging && !filter && <DuplicatePayeesBar />}
      {ticked && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: '10px 12px',
            backgroundColor: gw.surfaceRaised,
            borderBottom: `1px solid ${gw.line}`,
          }}
        >
          <span style={{ flex: 1, fontSize: 14, lineHeight: 1.4 }}>
            {ticked.size < 2 ? (
              <Trans>Tap every name of the same shop.</Trans>
            ) : (
              <Trans>Ticked: {{ number: ticked.size }}</Trans>
            )}
          </span>
          <Button
            variant="primary"
            isDisabled={ticked.size < 2}
            onPress={handleMerge}
            style={{ minHeight: 40, padding: '0 18px', fontSize: 15 }}
          >
            <Trans>Merge these</Trans>
          </Button>
        </View>
      )}
      <PayeesList
        payees={filteredPayees}
        ruleCounts={ruleCounts}
        isRuleCountsLoading={isRuleCountsLoading}
        isLoading={isPending}
        tickedIds={ticked ?? undefined}
        onPayeePress={
          isMerging ? payee => toggleTick(payee.id) : handlePayeePress
        }
        onPayeeDelete={handlePayeeDelete}
        onPayeeRuleAction={handlePayeeRuleAction}
      />
    </Page>
  );
}
