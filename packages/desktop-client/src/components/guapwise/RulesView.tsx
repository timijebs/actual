import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { css } from '@emotion/css';

import type { RulesOrder, RulesShown } from './rulesList';
import { gw } from './tokens';

type RulesViewBarProps = {
  shown: RulesShown;
  counts: Record<RulesShown, number>;
  hasBills: boolean;
  order: RulesOrder;
  onShow: (shown: RulesShown) => void;
  onOrder: (order: RulesOrder) => void;
};

/** Above the rules: your own or the bills' ones, and their order. */
export function RulesViewBar({
  shown,
  counts,
  hasBills,
  order,
  onShow,
  onOrder,
}: RulesViewBarProps) {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        flexShrink: 0,
        padding: isNarrowWidth ? '10px 12px' : 0,
      }}
    >
      {hasBills ? (
        <div role="group" aria-label={t('Which rules')} className={groupClass}>
          <Tab isOn={shown === 'own'} onPress={() => onShow('own')}>
            <Trans>Your rules</Trans> <Count>{counts.own}</Count>
          </Tab>
          <Tab isOn={shown === 'bills'} onPress={() => onShow('bills')}>
            <Trans>Scheduled bills</Trans> <Count>{counts.bills}</Count>
          </Tab>
        </div>
      ) : (
        <span />
      )}
      <select
        aria-label={t('Order')}
        value={order}
        onChange={event =>
          onOrder(event.target.value === 'run' ? 'run' : 'name')
        }
        className={selectClass}
        style={{ minHeight: isNarrowWidth ? 40 : 32 }}
      >
        <option value="name">{t('A to Z')}</option>
        <option value="run">
          <Trans>As they run</Trans>
        </option>
      </select>
    </div>
  );
}

function Tab({
  isOn,
  onPress,
  children,
}: {
  isOn: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const { isNarrowWidth } = useResponsive();
  return (
    <button
      type="button"
      aria-pressed={isOn}
      onClick={onPress}
      style={{
        minHeight: isNarrowWidth ? 34 : 26,
        padding: '0 12px',
        borderRadius: 999,
        border: 0,
        background: isOn ? gw.tileHover : 'transparent',
        color: isOn ? gw.text : gw.muted,
        font: 'inherit',
        fontSize: 13,
        fontWeight: 600,
        whiteSpace: 'nowrap',
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  );
}

function Count({ children }: { children: ReactNode }) {
  return (
    <span
      style={{
        color: gw.muted,
        fontWeight: 400,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {children}
    </span>
  );
}

const groupClass = css({
  display: 'flex',
  padding: 3,
  borderRadius: 999,
  background: gw.surfaceRaised,
  border: `1px solid ${gw.line}`,
});

const selectClass = css({
  padding: '0 10px',
  borderRadius: 10,
  border: `1px solid ${gw.line}`,
  background: gw.surfaceRaised,
  color: gw.text,
  font: 'inherit',
  fontSize: 13,
  colorScheme: 'dark',
});
