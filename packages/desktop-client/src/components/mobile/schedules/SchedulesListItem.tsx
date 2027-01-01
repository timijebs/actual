import type { GridListItemProps } from 'react-aria-components';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { theme } from '@actual-app/components/theme';
import * as monthUtils from '@actual-app/core/shared/months';
import { getScheduledAmount } from '@actual-app/core/shared/schedules';
import type { ScheduleStatusType } from '@actual-app/core/shared/schedules';
import { titleFirst } from '@actual-app/core/shared/util';
import type { ScheduleEntity } from '@actual-app/core/types/models';
import type { WithRequired } from '@actual-app/core/types/util';

import { Money, RowText, RowTile } from '#components/guapwise/phone/ui';
import { gw } from '#components/guapwise/tokens';
import { useAccountFormat } from '#components/guapwise/useCurrency';
import { ActionableGridListItem } from '#components/mobile/ActionableGridListItem';
import { useAccount } from '#hooks/useAccount';
import { useLocale } from '#hooks/useLocale';
import { usePayeesById } from '#hooks/usePayees';
import { getStatusLabel } from '#util/schedule';
import { getShownScheduleName } from '#util/schedule-names';

const statusColours: Partial<Record<ScheduleStatusType, string>> = {
  missed: gw.red,
  due: gw.gold,
  paid: gw.green,
};

type SchedulesListItemProps = {
  onDelete: () => void;
  status: ScheduleStatusType;
} & WithRequired<GridListItemProps<ScheduleEntity>, 'value'>;

export function SchedulesListItem({
  value: schedule,
  onDelete,
  status,
  ...props
}: SchedulesListItemProps) {
  const { t } = useTranslation();
  const format = useAccountFormat(schedule._account);
  const locale = useLocale();
  const account = useAccount(schedule._account ?? '');
  const { data: payees } = usePayeesById();
  const payeeName = schedule._payee ? payees?.[schedule._payee]?.name : null;

  const amount = getScheduledAmount(schedule._amount);
  const amountStr =
    (schedule._amountOp === 'isapprox' || schedule._amountOp === 'isbetween'
      ? '~'
      : '') +
    (amount > 0 && schedule._amountOp === 'is' ? '+' : '') +
    format(Math.abs(amount || 0));

  // Most schedules have no name of their own: who is paid says enough
  const title =
    getShownScheduleName(schedule.name) || payeeName || t('Unnamed schedule');

  const next = schedule.next_date;
  const isThisYear = next?.slice(0, 4) === monthUtils.currentDay().slice(0, 4);
  const note = [
    next &&
      monthUtils.format(next, isThisYear ? 'd MMM' : 'd MMM yyyy', locale),
    account?.name,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <ActionableGridListItem
      id={schedule.id}
      value={schedule}
      textValue={title}
      actions={
        <Button
          variant="bare"
          onPress={onDelete}
          style={{
            color: theme.errorText,
            width: '100%',
          }}
        >
          <Trans>Delete</Trans>
        </Button>
      }
      {...props}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          width: '100%',
          textAlign: 'left',
        }}
      >
        <RowTile icon="repeat" />
        <RowText title={title} note={note} />
        <span
          style={{
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: 2,
          }}
        >
          <Money colour={amount > 0 ? gw.green : gw.text}>{amountStr}</Money>
          <span
            style={{ fontSize: 13, color: statusColours[status] ?? gw.muted }}
          >
            {titleFirst(getStatusLabel(status))}
          </span>
        </span>
      </div>
    </ActionableGridListItem>
  );
}
