import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import { format as monthUtilFormat } from '@actual-app/core/shared/months';
import { getNormalisedString } from '@actual-app/core/shared/normalisation';
import { q } from '@actual-app/core/shared/query';
import { getScheduledAmount } from '@actual-app/core/shared/schedules';
import type { ScheduleEntity } from '@actual-app/core/types/models';

import { PhoneSearch } from '#components/guapwise/phone/PhoneSearch';
import { MobilePageHeader, Page } from '#components/Page';
import { SettingsBackButton } from '#components/settings/SettingsBackButton';
import { useAccounts } from '#hooks/useAccounts';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';
import { useNavigate } from '#hooks/useNavigate';
import { usePayees } from '#hooks/usePayees';
import { useSchedules } from '#hooks/useSchedules';
import { useUndo } from '#hooks/useUndo';
import { addNotification } from '#notifications/notificationsSlice';
import { useDispatch } from '#redux';

import { AddScheduleButton } from './AddScheduleButton';
import { SchedulesList } from './SchedulesList';

export function MobileSchedulesPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { showUndoNotification } = useUndo();
  const [filter, setFilter] = useState('');
  const [showCompleted, setShowCompleted] = useState(false);
  const format = useFormat();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';

  const schedulesQuery = useMemo(() => q('schedules').select('*'), []);
  const {
    isLoading: isSchedulesLoading,
    schedules,
    statuses,
  } = useSchedules({ query: schedulesQuery });

  const { data: payees = [] } = usePayees();
  const { data: accounts = [] } = useAccounts();

  const filterIncludes = (str: string | null | undefined) =>
    str
      ? getNormalisedString(str).includes(getNormalisedString(filter)) ||
        getNormalisedString(filter).includes(getNormalisedString(str))
      : false;

  const baseSchedules = filter
    ? schedules.filter(schedule => {
        const payee = payees.find(p => schedule._payee === p.id);
        const account = accounts.find(a => schedule._account === a.id);
        const amount = getScheduledAmount(schedule._amount);
        const amountStr =
          (schedule._amountOp === 'isapprox' ||
          schedule._amountOp === 'isbetween'
            ? '~'
            : '') +
          (amount > 0 ? '+' : '') +
          format(Math.abs(amount || 0), 'financial');
        const dateStr = schedule.next_date
          ? monthUtilFormat(schedule.next_date, dateFormat)
          : null;
        const statusLabel = statuses.get(schedule.id);

        return (
          filterIncludes(schedule.name) ||
          filterIncludes(payee?.name) ||
          filterIncludes(account?.name) ||
          filterIncludes(amountStr) ||
          filterIncludes(statusLabel) ||
          filterIncludes(dateStr)
        );
      })
    : schedules;
  const hasCompletedSchedules = baseSchedules.some(
    schedule => schedule.completed,
  );
  const filteredSchedules = showCompleted
    ? baseSchedules
    : baseSchedules.filter(schedule => !schedule.completed);

  const handleSchedulePress = useCallback(
    (schedule: ScheduleEntity) => {
      void navigate(`/schedules/${schedule.id}`);
    },
    [navigate],
  );

  const handleScheduleDelete = useCallback(
    async (schedule: ScheduleEntity) => {
      try {
        await send('schedule/delete', { id: schedule.id });
        showUndoNotification({
          message: t('Schedule deleted successfully'),
        });
      } catch (error) {
        console.error('Failed to delete schedule:', error);
        dispatch(
          addNotification({
            notification: {
              type: 'error',
              message: t('Failed to delete schedule. Please try again.'),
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
          title={t('Bills and repeats')}
          leftContent={<SettingsBackButton />}
          rightContent={<AddScheduleButton />}
        />
      }
      padding={0}
    >
      <PhoneSearch
        isOnPage
        placeholder={t('Filter schedules…')}
        value={filter}
        onChange={setFilter}
      />
      <SchedulesList
        schedules={filteredSchedules}
        isFiltered={filter !== ''}
        isLoading={isSchedulesLoading}
        statuses={statuses}
        onSchedulePress={handleSchedulePress}
        onScheduleDelete={handleScheduleDelete}
        hasCompletedSchedules={hasCompletedSchedules}
        showCompleted={showCompleted}
        onShowCompleted={() => setShowCompleted(true)}
      />
    </Page>
  );
}
