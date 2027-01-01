import { useState } from 'react';
import type { FormEvent, RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';

import { useFormat } from '#hooks/useFormat';
import { SheetNameProvider } from '#hooks/useSheetName';
import { addNotification } from '#notifications/notificationsSlice';
import { useDispatch } from '#redux';

import { CategorySelect } from './CategorySelect';
import { GwPopover } from './GwPopover';
import { IconTile } from './IconTile';
import { LeftAfter } from './mobile/QuickAdd';
import { suggestPayees } from './phone/payeeHabits';
import { Segments } from './phone/ui';
import { EditorButton, Field, inputClass } from './TargetEditor';
import { gw } from './tokens';
import { useFx } from './useCurrency';
import { useQuickAdd } from './useQuickAdd';
import type { QuickAddKind } from './useQuickAdd';

type QuickAddPopoverProps = {
  triggerRef: RefObject<HTMLElement | null>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Opened from an account's own screen: that account comes first. */
  accountId?: string;
};

/**
 * The gold + on the laptop: a payment from any screen, without going to its
 * account first. The amount, then who it was with; the rest is filled in
 * from last time.
 */
export function QuickAddPopover({
  triggerRef,
  isOpen,
  onOpenChange,
  accountId,
}: QuickAddPopoverProps) {
  return (
    <GwPopover
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement="right top"
      width={372}
      style={{ padding: 18, fontFamily: gw.font }}
    >
      <QuickAddForm accountId={accountId} onClose={() => onOpenChange(false)} />
    </GwPopover>
  );
}

function QuickAddForm({
  accountId,
  onClose,
}: {
  accountId?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const dispatch = useDispatch();
  const fx = useFx();
  const [amountText, setAmountText] = useState('');
  const amount = Math.abs(format.fromEdit(amountText, 0) ?? 0);
  const [lastAdded, setLastAdded] = useState<string | null>(null);
  const entry = useQuickAdd({ amount, startAccountId: accountId });
  const { kind, isTransfer, account, category, payeeText } = entry;
  const currencyCode = fx.currencyOf(account?.id)?.code;

  // While a name is typed these are the ones that match it, before that the
  // last ones used. Once it is one of them there is nothing left to offer.
  const suggestions = entry.exactPayee
    ? []
    : suggestPayees(entry.payees, entry.recentPayeeIds, payeeText, 5);

  async function save(addAnother: boolean) {
    const added = await entry.save();
    if (added == null) {
      return;
    }
    if (!addAnother) {
      onClose();
      dispatch(
        addNotification({ notification: { type: 'message', message: added } }),
      );
      return;
    }
    setLastAdded(added);
    setAmountText('');
    entry.startNext();
    document.getElementById(AMOUNT_ID)?.focus();
  }

  return (
    <form
      data-guide="quick-add-form"
      aria-label={t('Add a transaction')}
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void save(false);
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <div style={{ display: 'flex' }}>
        <Segments<QuickAddKind>
          label={t('Money out, in or moved')}
          options={[
            ['spent', t('Spent')],
            ['received', t('Received')],
            ['transfer', t('Transfer')],
          ]}
          value={kind}
          onChange={entry.setKind}
          background={gw.surfaceRaised}
        />
      </div>

      <div>
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <input
            id={AMOUNT_ID}
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just opened this pop-up to type an amount
            autoFocus
            aria-label={t('Amount')}
            inputMode="decimal"
            autoComplete="off"
            value={amountText}
            placeholder={format(0, 'financial')}
            onChange={event => {
              setAmountText(event.target.value);
              setLastAdded(null);
            }}
            className={amountClass}
            style={{ color: kind === 'received' ? gw.green : gw.text }}
          />
          {currencyCode && (
            <span style={{ color: gw.muted, fontWeight: 600 }}>
              {currencyCode}
            </span>
          )}
        </div>
        <div
          role="status"
          style={{
            minHeight: 18,
            textAlign: 'center',
            fontSize: 13,
            color: gw.muted,
          }}
        >
          {lastAdded && amount === 0 ? (
            <span style={{ color: gw.green }}>{lastAdded}</span>
          ) : category && !category.is_income ? (
            <SheetNameProvider
              name={monthUtils.sheetForMonth(
                monthUtils.monthFromDate(entry.date),
              )}
            >
              <LeftAfter
                size={13}
                category={category}
                change={fx.toBase(account?.id, entry.signed)}
              />
            </SheetNameProvider>
          ) : null}
        </div>
      </div>

      {isTransfer ? (
        <div style={pairStyle}>
          <Field label={t('From')}>
            <AccountSelect
              accounts={entry.openAccounts}
              value={account?.id ?? ''}
              onChange={entry.setAccountId}
            />
          </Field>
          <Field label={t('To')}>
            <AccountSelect
              accounts={entry.openAccounts.filter(
                each => each.id !== account?.id,
              )}
              value={entry.toAccount?.id ?? ''}
              onChange={entry.setToAccountId}
            />
          </Field>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Field label={kind === 'received' ? t('From') : t('Paid to')}>
            <input
              value={payeeText}
              autoComplete="off"
              placeholder={t('Shop, person or company')}
              onChange={event => entry.typePayee(event.target.value)}
              className={inputClass}
            />
          </Field>
          {suggestions.length > 0 && (
            <div
              role="group"
              aria-label={t('Suggested payees')}
              style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}
            >
              {suggestions.map(payee => (
                <button
                  key={payee.id}
                  type="button"
                  onClick={() => entry.pickPayee(payee)}
                  className={chipClass}
                >
                  {payee.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {entry.arrives && (
        <Field
          label={t('Arrived, in {{currency}}', {
            currency: entry.arrives.code,
          })}
        >
          <input
            inputMode="decimal"
            autoComplete="off"
            value={entry.arrives.text}
            placeholder={entry.arrives.guess && `≈ ${entry.arrives.guess}`}
            onChange={event => entry.arrives?.setText(event.target.value)}
            className={inputClass}
          />
        </Field>
      )}

      {entry.takesCategory && (
        <Field label={t('Category')}>
          <CategorySelect
            value={category?.id ?? ''}
            onChange={id => entry.setCategoryId(id === '' ? null : id)}
            hasIncome={kind === 'received'}
            noneLabel={t('No category yet')}
          />
        </Field>
      )}

      <div style={isTransfer ? undefined : pairStyle}>
        {!isTransfer && (
          <Field label={t('Account')}>
            <AccountSelect
              accounts={entry.openAccounts}
              value={account?.id ?? ''}
              onChange={entry.setAccountId}
            />
          </Field>
        )}
        <Field label={t('Date')}>
          <input
            type="date"
            value={entry.date}
            onChange={event =>
              entry.setDate(event.target.value || monthUtils.currentDay())
            }
            className={inputClass}
          />
        </Field>
      </div>

      <Field label={t('Memo')}>
        <input
          value={entry.memo ?? ''}
          autoComplete="off"
          onChange={event => entry.setMemo(event.target.value)}
          className={inputClass}
        />
      </Field>

      <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
        <IconTile
          icon="plus"
          label={t('Save and add another')}
          disabled={!entry.canSave}
          onClick={() => void save(true)}
          style={{ width: 44, height: 40, background: gw.tile }}
        />
        <EditorButton isPrimary isDisabled={!entry.canSave} type="submit">
          <Trans>Save</Trans>
        </EditorButton>
      </div>
    </form>
  );
}

const AMOUNT_ID = 'gw-quick-add-amount';

const pairStyle = {
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
  gap: 10,
} as const;

const amountClass = css({
  width: '100%',
  minWidth: 0,
  padding: 0,
  border: 0,
  outline: 'none',
  background: 'transparent',
  font: 'inherit',
  fontSize: 36,
  fontWeight: 700,
  lineHeight: 1.3,
  letterSpacing: '-0.02em',
  textAlign: 'center',
  fontVariantNumeric: 'tabular-nums',
  caretColor: gw.gold,
  '&::placeholder': { color: gw.disabled, opacity: 1 },
});

const chipClass = css({
  maxWidth: '100%',
  height: 30,
  padding: '0 11px',
  border: 0,
  borderRadius: 10,
  background: gw.surfaceRaised,
  color: gw.text,
  font: 'inherit',
  fontSize: 13,
  fontWeight: 500,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  cursor: 'pointer',
  '&:hover': { background: gw.tile },
});

function AccountSelect({
  accounts,
  value,
  onChange,
}: {
  accounts: Array<{ id: string; name: string }>;
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <select
      value={value}
      onChange={event => onChange(event.target.value)}
      className={inputClass}
    >
      <option value="" disabled>
        <Trans>Choose an account</Trans>
      </option>
      {accounts.map(account => (
        <option key={account.id} value={account.id}>
          {account.name}
        </option>
      ))}
    </select>
  );
}
