import type { CSSProperties } from '@actual-app/components/styles';
import { getCurrency } from '@actual-app/core/shared/currencies';
import type { AccountEntity } from '@actual-app/core/types/models';

import { gw } from '#components/guapwise/tokens';
import {
  formatIn,
  useFx,
  useFxAdjustment,
} from '#components/guapwise/useCurrency';
import { CellValue, CellValueText } from '#components/spreadsheet/CellValue';
import { usePrivacyMode } from '#hooks/usePrivacyMode';
import type { Binding, SheetFields } from '#spreadsheet';

type SidebarBalanceProps<FieldName extends SheetFields<'account'>> = {
  binding: Binding<'account', FieldName>;
  style?: CSSProperties;
  testId?: string;
  /**
   * GuapWise: for a total, which accounts it adds up, so accounts kept in
   * another currency count in the budget's currency.
   */
  includes?: (account: AccountEntity) => boolean;
  /** GuapWise: the one account this balance belongs to. */
  accountId?: string;
};

export function SidebarBalance<FieldName extends SheetFields<'account'>>({
  binding,
  style,
  testId,
  includes,
  accountId,
}: SidebarBalanceProps<FieldName>) {
  const fx = useFx();
  const adjustment = useFxAdjustment(includes ?? (() => false));
  const currency = fx.currencyOf(accountId);
  const isPrivate = usePrivacyMode();

  return (
    <CellValue<'account', FieldName> binding={binding} type="financial">
      {props => {
        const stored = typeof props.value === 'number' ? props.value : 0;
        const value =
          props.value == null
            ? props.value
            : currency && accountId
              ? fx.toBase(accountId, stored)
              : includes
                ? stored + adjustment
                : props.value;
        const text = (
          <CellValueText<'account', FieldName>
            {...props}
            value={value as typeof props.value}
            data-testid={testId ?? props.name}
            title={
              currency && !isPrivate
                ? formatIn(stored, currency.code)
                : undefined
            }
            style={{ textAlign: 'right', ...style }}
          />
        );
        if (!currency) return text;
        // A small tag says the account itself holds another currency.
        return (
          <>
            <span
              title={currency.code}
              style={{
                fontSize: 10,
                fontWeight: 700,
                lineHeight: '14px',
                padding: '0 4px',
                borderRadius: 4,
                color: gw.gold,
                background: gw.goldSoft,
                flexShrink: 0,
              }}
            >
              {getCurrency(currency.code).symbol || currency.code}
            </span>
            {text}
          </>
        );
      }}
    </CellValue>
  );
}
