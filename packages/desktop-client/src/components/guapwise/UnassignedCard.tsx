import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { css } from '@emotion/css';

import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { useAccounts } from '#hooks/useAccounts';
import { useFormat } from '#hooks/useFormat';
import { replaceModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';
import { envelopeBudget } from '#spreadsheet/bindings';

import {
  AutoAssignList,
  hasNothingToFillFrom,
  useAutoAssignPreview,
} from './AutoAssign';
import { ExchangeRatesLine } from './ExchangeRates';
import { ExpectedMoneyCard, ForecastTag } from './forecast/ForecastControls';
import { useForecast } from './forecast/forecastStore';
import { GwPopover } from './GwPopover';
import { ManualAssign } from './ManualAssign';
import { PhoneIcon } from './phone/icons';
import { Money } from './phone/ui';
import { ChevronDownIcon, spentText } from './PlanTable';
import { BoltIcon } from './SideCards';
import { gw } from './tokens';
import { useUnassigned } from './useUnassigned';

type UnassignedCardProps = {
  month: string;
  /** The category picked in the Budget, offered first when assigning by hand. */
  selectedCategoryId?: string;
  /** The month's totals under it; off while a category's own card shows. */
  hasTotals: boolean;
};

/**
 * What is left to assign, always at the top of the side pane, with the
 * month's totals under it. The same card as on the phone.
 */
export function UnassignedCard({
  month,
  selectedCategoryId,
  hasTotals,
}: UnassignedCardProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const dispatch = useDispatch();
  const { status } = useForecast();
  const { data: accounts } = useAccounts();
  const toBudget = useUnassigned() ?? 0;
  const assigned = -(useEnvelopeSheetValue(envelopeBudget.totalBudgeted) ?? 0);
  const spent = useEnvelopeSheetValue(envelopeBudget.totalSpent) ?? 0;
  const available = useEnvelopeSheetValue(envelopeBudget.totalBalance) ?? 0;

  const isOver = toBudget < 0;
  const isZero = toBudget === 0;
  // A budget with no accounts has no money to assign yet, which is not the
  // same as being done.
  const isEmpty = isZero && accounts?.length === 0;
  const label = isOver
    ? t('Assigned too much')
    : isEmpty
      ? t('No money here yet')
      : isZero
        ? t('Everything is assigned')
        : t('Unassigned');
  const quiet = isOver ? gw.white : gw.muted;
  // What came in from last month, so the four add up:
  // carried over + assigned - spent = available.
  const totals = [
    [t('Carried over'), format(available - assigned - spent, 'financial')],
    [t('Assigned'), format(assigned, 'financial')],
    [t('Spent'), spentText(format, spent)],
    [t('Available'), format(available, 'financial')],
  ];

  return (
    <section
      data-guide="unassigned"
      style={{
        flexShrink: 0,
        padding: 18,
        borderRadius: 20,
        background: isOver ? gw.overBg : gw.surface,
        color: isOver ? gw.white : gw.text,
        transition: 'background 200ms',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <div style={{ flex: '1 1 auto', minWidth: 0 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 14,
              fontWeight: 500,
              color: quiet,
            }}
          >
            {label}
            <ForecastTag />
          </div>
          <Money
            size={32}
            weight={700}
            colour={isOver ? gw.white : isZero ? gw.text : gw.green}
            style={{ letterSpacing: '-0.02em', lineHeight: 1.25 }}
          >
            {format(toBudget, 'financial')}
          </Money>
        </div>
        {isEmpty ? (
          <button
            type="button"
            onClick={() =>
              dispatch(
                replaceModal({ modal: { name: 'add-account', options: {} } }),
              )
            }
            className={heroButtonClass}
          >
            <Trans>Add account</Trans>
          </button>
        ) : isZero ? (
          <span
            style={{
              width: 40,
              height: 40,
              borderRadius: 14,
              background: gw.greenSoft,
              color: gw.green,
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <PhoneIcon name="check" size={20} weight={2.6} />
          </span>
        ) : (
          <AssignButton
            month={month}
            toBudget={toBudget}
            selectedCategoryId={selectedCategoryId}
          />
        )}
      </div>
      {status.active && (
        <div
          style={{
            marginTop: 14,
            // Expected money adapts to the room it has
            containerType: 'inline-size',
          }}
        >
          <ExpectedMoneyCard month={month} />
        </div>
      )}
      {hasTotals && (
        <dl
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '10px 20px',
            margin: '14px 0 0',
            paddingTop: 14,
            borderTop: `1px solid ${isOver ? gw.overButton : gw.surfaceRaised}`,
          }}
        >
          {totals.map(([name, amount]) => (
            <div key={name}>
              <dt style={{ fontSize: 13, color: quiet }}>{name}</dt>
              <dd style={{ margin: '1px 0 0' }}>
                <Money size={15} colour={isOver ? gw.white : gw.text}>
                  {amount}
                </Money>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {hasTotals && (
        <ExchangeRatesLine
          month={month}
          colour={quiet}
          line={isOver ? gw.overButton : gw.surfaceRaised}
        />
      )}
    </section>
  );
}

const heroButtonClass = css({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  flexShrink: 0,
  height: 44,
  padding: '0 16px',
  borderRadius: 14,
  border: 0,
  background: gw.gold,
  color: gw.onGold,
  font: 'inherit',
  fontSize: 15,
  fontWeight: 700,
  cursor: 'pointer',
  '&:hover': { background: gw.goldHover },
});

/** Opens the ways to assign: Quick fill, or an amount by hand. */
function AssignButton({
  month,
  toBudget,
  selectedCategoryId,
}: {
  month: string;
  toBudget: number;
  selectedCategoryId?: string;
}) {
  const { t } = useTranslation();
  const preview = useAutoAssignPreview(month, []);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [tab, setTab] = useState<'auto' | 'manual'>('auto');
  const isOver = toBudget < 0;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-guide="assign-button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => {
          // Fixing an overspend is usually one category: start there. In a
          // new budget Quick fill has nothing to go by yet.
          setTab(isOver || hasNothingToFillFrom(preview) ? 'manual' : 'auto');
          setIsOpen(true);
        }}
        className={heroButtonClass}
      >
        {isOver ? <Trans>Fix</Trans> : <Trans>Assign</Trans>}
        <ChevronDownIcon />
      </button>
      <GwPopover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="bottom end"
        width={320}
        style={{ padding: 14 }}
      >
        <div data-guide="assign-pop-up">
          <div
            role="tablist"
            data-guide="assign-ways"
            aria-label={t('How to assign')}
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              margin: '-14px -14px 14px',
              borderBottom: `1px solid ${gw.line}`,
            }}
          >
            <AssignTab isActive={tab === 'auto'} onPress={() => setTab('auto')}>
              <BoltIcon />
              <Trans>Quick fill</Trans>
            </AssignTab>
            <AssignTab
              isActive={tab === 'manual'}
              onPress={() => setTab('manual')}
              guide="assign-by-hand"
            >
              <Trans>By hand</Trans>
            </AssignTab>
          </div>
          {tab === 'auto' ? (
            <AutoAssignList
              month={month}
              preview={preview}
              selected={[]}
              onDone={() => setIsOpen(false)}
            />
          ) : (
            <ManualAssign
              month={month}
              toBudget={toBudget}
              defaultCategoryId={selectedCategoryId}
              onDone={() => setIsOpen(false)}
            />
          )}
        </div>
      </GwPopover>
    </>
  );
}

function AssignTab({
  isActive,
  onPress,
  guide,
  children,
}: {
  isActive: boolean;
  onPress: () => void;
  /** The mark the guides point at. */
  guide?: string;
  children: ReactNode;
}) {
  return (
    <button
      data-guide={guide}
      type="button"
      role="tab"
      aria-selected={isActive}
      onClick={onPress}
      className={css({
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        padding: '12px 0 10px',
        border: 0,
        borderBottom: `2px solid ${isActive ? gw.gold : 'transparent'}`,
        background: 'transparent',
        color: isActive ? gw.gold : gw.muted,
        font: 'inherit',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
        '&:hover': { color: isActive ? gw.gold : gw.text },
      })}
    >
      {children}
    </button>
  );
}
