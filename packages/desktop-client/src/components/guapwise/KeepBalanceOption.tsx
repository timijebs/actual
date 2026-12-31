import { Trans } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';

import { LabeledCheckbox } from '#components/forms/LabeledCheckbox';
import { useDateFormat } from '#hooks/useDateFormat';
import { useQuery } from '#hooks/useQuery';

/** The day the balance typed for a new account is from; null without one. */
export function useStartingBalanceDate(accountId: string) {
  const { data } = useQuery<{ date: string }>(
    () =>
      q('transactions')
        .filter({ account: accountId, starting_balance_flag: true })
        .orderBy('date')
        .limit(1)
        .select('date'),
    [accountId],
  );
  return data?.[0]?.date ?? null;
}

/**
 * Shown when a file has payments from before the account was added: they are
 * in the balance that was typed, so adding them on top would count them twice.
 */
export function KeepBalanceOption({
  startDate,
  isChecked,
  onChange,
}: {
  startDate: string;
  isChecked: boolean;
  onChange: (isChecked: boolean) => void;
}) {
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  return (
    <LabeledCheckbox
      id="keep-starting-balance"
      checked={isChecked}
      onChange={() => onChange(!isChecked)}
    >
      <Trans>
        Keep this account&apos;s balance the same. Payments up to{' '}
        {{ date: monthUtils.format(startDate, dateFormat) }} are already in the
        balance you typed.
      </Trans>
    </LabeledCheckbox>
  );
}
