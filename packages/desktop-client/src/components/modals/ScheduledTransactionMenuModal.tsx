import React, { useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { format } from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import {
  extractScheduleConds,
  scheduleIsRecurring,
} from '@actual-app/core/shared/schedules';

import { BillPayments } from '#components/guapwise/BillPayments';
import { MobileSheet } from '#components/mobile/MobileSheet';
import { MobileSheetRow } from '#components/mobile/MobileSheetRow';
import { MobileSheetSection } from '#components/mobile/MobileSheetSection';
import { useLocale } from '#hooks/useLocale';
import { useSchedules } from '#hooks/useSchedules';
import { collapseModals } from '#modals/modalsSlice';
import type { Modal as ModalType } from '#modals/modalsSlice';
import { useDispatch } from '#redux';
import { getShownScheduleName } from '#util/schedule-names';

type ScheduledTransactionMenuModalProps = Extract<
  ModalType,
  { name: 'scheduled-transaction-menu' }
>['options'];

export function ScheduledTransactionMenuModal({
  transactionId,
  onSkip,
  onPost,
  onComplete,
}: ScheduledTransactionMenuModalProps) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const locale = useLocale();
  const [isPicking, setIsPicking] = useState(false);
  const scheduleId = transactionId?.split('/')?.[1];
  const schedulesQuery = useMemo(
    () => q('schedules').filter({ id: scheduleId }).select('*'),
    [scheduleId],
  );
  const { isLoading: isSchedulesLoading, schedules } = useSchedules({
    query: schedulesQuery,
  });

  if (isSchedulesLoading) {
    return null;
  }

  const schedule = schedules?.[0];
  if (!schedule) {
    return null;
  }

  const { date: dateCond } = extractScheduleConds(schedule._conditions);

  const canBeSkipped = scheduleIsRecurring(dateCond);
  const canBeCompleted = !scheduleIsRecurring(dateCond);

  if (isPicking) {
    return (
      <MobileSheet
        name="scheduled-transaction-menu"
        title={getShownScheduleName(schedule.name) || t('Schedule')}
      >
        <View style={{ padding: `0 ${spacing.md}px ${spacing.md}px` }}>
          <BillPayments
            billId={schedule.id}
            onDone={() =>
              dispatch(
                collapseModals({ rootModalName: 'scheduled-transaction-menu' }),
              )
            }
          />
        </View>
      </MobileSheet>
    );
  }

  return (
    <MobileSheet
      name="scheduled-transaction-menu"
      title={getShownScheduleName(schedule.name) || t('Schedule')}
    >
      <View
        style={{
          alignItems: 'center',
          padding: `${spacing.xs}px ${spacing.md}px ${spacing.md}px`,
        }}
      >
        <Text
          style={{
            ...styles.smallText,
            color: theme.pageTextLight,
            marginBottom: spacing.xxs,
          }}
        >
          <Trans>Scheduled date</Trans>
        </Text>
        <Text style={{ ...styles.mediumText, fontWeight: 600 }}>
          {format(schedule.next_date || '', 'MMMM dd, yyyy', locale)}
        </Text>
      </View>

      <MobileSheetSection>
        <MobileSheetRow
          label={t('Already paid')}
          onPress={() => setIsPicking(true)}
        />
        <MobileSheetRow
          label={t('Enter on its due date')}
          onPress={() => onPost(transactionId)}
        />
        <MobileSheetRow
          label={t('Enter now')}
          onPress={() => onPost(transactionId, true)}
        />
        {canBeSkipped && (
          <MobileSheetRow
            label={t('Skip next')}
            onPress={() => onSkip(transactionId)}
          />
        )}
        {canBeCompleted && (
          <MobileSheetRow
            label={t('Mark as completed')}
            onPress={() => onComplete(transactionId)}
          />
        )}
      </MobileSheetSection>
    </MobileSheet>
  );
}
