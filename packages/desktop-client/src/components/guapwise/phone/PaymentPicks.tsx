import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import type { TransactionEntity } from '@actual-app/core/types/models';

import { gw } from '#components/guapwise/tokens';
import { useAccounts } from '#hooks/useAccounts';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useLocale } from '#hooks/useLocale';
import { usePayeesById } from '#hooks/usePayees';
import type { Actions } from '#hooks/useSelected';

import { PhoneIcon } from './icons';
import {
  Money,
  PhoneCard,
  phoneRowClass,
  pressable,
  RowText,
  WideButton,
} from './ui';

const FIRST = 10;

/** Payments that fit a bill or a rule, to tick some of them. */
export function PaymentPicks({
  transactions,
  selected,
  empty,
}: {
  transactions: readonly TransactionEntity[];
  selected: { items: Set<string>; dispatch: (action: Actions) => void };
  /** What it says when there are none. */
  empty: string;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const format = useFormat();
  const { data: payees = {} } = usePayeesById();
  const { data: accounts = [] } = useAccounts();
  const { data: categories } = useCategories();
  const [shown, setShown] = useState(FIRST);

  if (transactions.length === 0) {
    return (
      <p style={{ margin: '6px 4px', color: gw.muted, fontSize: 14 }}>
        {empty}
      </p>
    );
  }

  return (
    <>
      <PhoneCard>
        {transactions.slice(0, shown).map(transaction => {
          const isOn = selected.items.has(transaction.id);
          const name =
            (transaction.payee && payees[transaction.payee]?.name) ||
            t('No payee');
          const where =
            categories?.list.find(each => each.id === transaction.category)
              ?.name ??
            accounts.find(each => each.id === transaction.account)?.name;
          return (
            <button
              key={transaction.id}
              type="button"
              role="checkbox"
              aria-checked={isOn}
              onClick={() =>
                selected.dispatch({ type: 'select', id: transaction.id })
              }
              className={`${pressable} ${phoneRowClass}`}
              style={{ minHeight: 58 }}
            >
              <span
                aria-hidden="true"
                style={{
                  flexShrink: 0,
                  width: 24,
                  height: 24,
                  display: 'grid',
                  placeItems: 'center',
                  borderRadius: 8,
                  background: isOn ? gw.gold : gw.tile,
                  color: gw.onGold,
                }}
              >
                {isOn && <PhoneIcon name="check" size={16} />}
              </span>
              <RowText
                title={name}
                note={[
                  monthUtils.format(transaction.date, 'd MMM yyyy', locale),
                  where,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
              <Money
                size={16}
                colour={transaction.amount > 0 ? gw.green : gw.text}
              >
                {format(transaction.amount, 'financial')}
              </Money>
            </button>
          );
        })}
      </PhoneCard>
      {transactions.length > shown && (
        <WideButton
          onClick={() => setShown(shown + 50)}
          style={{ flex: 'none', minHeight: 46, background: gw.surface }}
        >
          <Trans>Show more ({{ number: transactions.length - shown }})</Trans>
        </WideButton>
      )}
    </>
  );
}
