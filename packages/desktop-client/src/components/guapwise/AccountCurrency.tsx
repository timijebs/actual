import { useRef, useState } from 'react';
import type { ComponentProps, RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import { currencies, getCurrency } from '@actual-app/core/shared/currencies';
import {
  FX_RATES_PREF,
  rateOn,
  readFxTable,
  serializeAccountCurrency,
} from '@actual-app/core/shared/guapwise-currency';
import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { useStore } from '#redux';

import { GwPopover } from './GwPopover';
import { ChevronDownIcon } from './PlanTable';
import { EditorButton, Field, inputClass } from './TargetEditor';
import { gw } from './tokens';
import { ensureRates, useFx, useSavePref } from './useCurrency';

const smallButtonClass = css({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  minHeight: 30,
  padding: '0 10px',
  borderRadius: 8,
  border: `1px solid ${gw.line}`,
  background: gw.surfaceRaised,
  color: gw.lilac,
  font: 'inherit',
  fontSize: 13,
  fontWeight: 500,
  cursor: 'pointer',
  '&:hover': { background: gw.tile, color: gw.text },
});

/** Shows a rate the way people read it: 1 € = ₦1,491.71. */
function rateText(base: string, code: string, rate: number) {
  const baseCurrency = getCurrency(base);
  const currency = getCurrency(code);
  const number = rate.toLocaleString(undefined, {
    maximumFractionDigits: rate >= 100 ? 2 : 4,
  });
  const one = baseCurrency.symbolFirst
    ? `${baseCurrency.symbol}1`
    : `1 ${baseCurrency.symbol || base}`;
  const other = currency.symbolFirst
    ? `${currency.symbol}${number}`
    : `${number} ${currency.symbol || code}`;
  return `${one} = ${other}`;
}

/**
 * The account header's currency button, for loans and tracking accounts
 * (accounts on the budget side stay in the budget's currency for now).
 */
export function AccountCurrencyButton({ account }: { account: AccountEntity }) {
  const { t } = useTranslation();
  const fx = useFx();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  if (!account.offbudget || account.closed) return null;
  const code = fx.currencyOf(account.id)?.code ?? fx.base;
  const currency = getCurrency(code);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        title={t('Currency of this account')}
        onClick={() => setIsOpen(true)}
        className={smallButtonClass}
      >
        {code ? `${currency.symbol} ${code}` : t('Currency')}
        <ChevronDownIcon />
      </button>
      <AccountCurrencyPopover
        account={account}
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
      />
    </>
  );
}

type AccountCurrencyPopoverProps = {
  account: AccountEntity;
  triggerRef: RefObject<HTMLElement | null>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  placement?: ComponentProps<typeof GwPopover>['placement'];
};

/**
 * Picks the currency an account holds. Its amounts stay as typed; GuapWise
 * shows them in the budget's currency wherever it adds money up, at daily
 * rates or at a rate typed here.
 */
export function AccountCurrencyPopover({
  isOpen,
  ...props
}: AccountCurrencyPopoverProps) {
  return (
    <GwPopover
      triggerRef={props.triggerRef}
      isOpen={isOpen}
      onOpenChange={props.onOpenChange}
      placement={props.placement ?? 'bottom start'}
      width={340}
    >
      {isOpen && <CurrencyForm {...props} />}
    </GwPopover>
  );
}

function CurrencyForm({
  account,
  onOpenChange,
}: Omit<AccountCurrencyPopoverProps, 'isOpen'>) {
  const { t } = useTranslation();
  const fx = useFx();
  const store = useStore();
  const save = useSavePref();
  const current = fx.currencyOf(account.id);
  const base = fx.base;
  const [code, setCode] = useState(current?.code ?? base);
  const [ownRate, setOwnRate] = useState(current?.rate != null);
  const [rateInput, setRateInput] = useState(
    current?.rate != null ? String(current.rate) : '',
  );
  const [convert, setConvert] = useState(true);
  const [state, setState] = useState<'idle' | 'saving' | 'no-rate'>('idle');

  if (!base) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h3 style={titleStyle}>
          <Trans>Currency</Trans>
        </h3>
        <span style={noteStyle}>
          <Trans>
            Pick your budget's own currency first, in Settings under Currency.
            Then an account can hold another one.
          </Trans>
        </span>
      </div>
    );
  }

  const oldCode = current?.code ?? base;
  const isForeign = code !== base;
  const changesCurrency = code !== oldCode;
  const typedRate = Number(rateInput.replace(/\s/g, '').replace(',', '.'));
  const hasTypedRate = Number.isFinite(typedRate) && typedRate > 0;
  const table = isForeign
    ? readFxTable(
        (store.getState().prefs.synced as Record<string, string | undefined>)[
          `${FX_RATES_PREF}${code}`
        ],
        base,
      )
    : null;
  const latest = table ? rateOn(table, monthUtils.currentDay()) : null;
  const canSave = !isForeign || !ownRate || hasTypedRate;
  const baseName = getCurrency(base).name;
  const codeName = getCurrency(code).name;

  const onSave = async () => {
    setState('saving');
    const value = isForeign
      ? serializeAccountCurrency({
          code,
          rate: ownRate && hasTypedRate ? typedRate : null,
        })
      : '';
    const willConvert = changesCurrency && convert;
    // Turning past amounts into the new currency needs its rates first.
    if (willConvert && isForeign && !ownRate) {
      const rates = await ensureRates({
        prefs: store.getState().prefs.synced as Record<
          string,
          string | undefined
        >,
        base,
        code,
        accountIds: [account.id],
        save,
        force: true,
      });
      if (!rates) {
        setState('no-rate');
        return;
      }
    }
    const result = await send('guapwise/account-currency-set', {
      accountId: account.id,
      value,
      convert: willConvert,
    });
    if (result && 'error' in result) {
      setState('no-rate');
      return;
    }
    onOpenChange(false);
  };

  return (
    <form
      onSubmit={event => {
        event.preventDefault();
        if (canSave) void onSave();
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <h3 style={titleStyle}>
        <Trans>Currency</Trans>
      </h3>
      <Field label={t('This account holds')}>
        <select
          value={code}
          onChange={event => {
            setCode(event.target.value);
            setState('idle');
          }}
          className={inputClass}
        >
          {currencies
            .filter(currency => currency.code !== '')
            .map(currency => (
              <option key={currency.code} value={currency.code}>
                {currency.code} · {currency.name}
                {currency.code === base ? ` (${t('budget')})` : ''}
              </option>
            ))}
        </select>
      </Field>

      {isForeign && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={labelStyle}>
            <Trans>Rate</Trans>
          </span>
          <label style={radioRow}>
            <input
              type="radio"
              name="rate"
              checked={!ownRate}
              onChange={() => setOwnRate(false)}
            />
            <span>
              <Trans>Daily rates from Frankfurter</Trans>
              {latest != null && (
                <span style={{ color: gw.muted }}>
                  {' · '}
                  {rateText(base, code, latest)}
                </span>
              )}
            </span>
          </label>
          <label style={radioRow}>
            <input
              type="radio"
              name="rate"
              checked={ownRate}
              onChange={() => setOwnRate(true)}
            />
            <Trans>My own rate, for example my broker's</Trans>
          </label>
          {ownRate && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                paddingLeft: 24,
              }}
            >
              <span style={{ fontSize: 14, whiteSpace: 'nowrap' }}>
                {rateText(base, code, 1).split('=')[0]}=
              </span>
              <input
                aria-label={t('Units of {{code}} for one {{base}}', {
                  code,
                  base,
                })}
                inputMode="decimal"
                value={rateInput}
                placeholder={latest != null ? String(latest) : '0'}
                onChange={event => setRateInput(event.target.value)}
                className={inputClass}
                style={{ minHeight: 34 }}
              />
              <span style={{ fontSize: 14 }}>{code}</span>
            </div>
          )}
        </div>
      )}

      {changesCurrency && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={labelStyle}>
            <Trans>Amounts already in this account</Trans>
          </span>
          <label style={radioRow}>
            <input
              type="radio"
              name="convert"
              checked={convert}
              onChange={() => setConvert(true)}
            />
            <span>
              {t(
                "They are in {{old}}: turn them into {{new}} at each day's rate",
                { old: getCurrency(oldCode).name, new: codeName },
              )}
            </span>
          </label>
          <label style={radioRow}>
            <input
              type="radio"
              name="convert"
              checked={!convert}
              onChange={() => setConvert(false)}
            />
            <span>
              {t('They are already in {{new}}: keep them as they are', {
                new: codeName,
              })}
            </span>
          </label>
        </div>
      )}

      <span style={noteStyle}>
        {isForeign
          ? t(
              'Amounts in this account stay in {{currency}}. Totals, net worth and the sidebar show them in {{base}}.',
              { currency: codeName, base: baseName },
            )
          : t("This account uses the budget's currency, {{base}}.", {
              base: baseName,
            })}
      </span>
      {state === 'no-rate' && (
        <span role="alert" style={{ ...noteStyle, color: gw.red }}>
          <Trans>
            GuapWise couldn't get rates for this currency right now. Type your
            own rate, or try again later.
          </Trans>
        </span>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <EditorButton onPress={() => onOpenChange(false)}>
          <Trans>Cancel</Trans>
        </EditorButton>
        <EditorButton
          type="submit"
          isPrimary
          isDisabled={!canSave || state === 'saving'}
        >
          <Trans>Save</Trans>
        </EditorButton>
      </div>
    </form>
  );
}

const titleStyle = { margin: 0, fontSize: 15, fontWeight: 600 } as const;
const labelStyle = { fontSize: 13, fontWeight: 600, color: gw.muted } as const;
const noteStyle = { fontSize: 12, color: gw.muted, lineHeight: 1.4 } as const;
const radioRow = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: 8,
  fontSize: 14,
  color: gw.text,
  accentColor: gw.gold,
  cursor: 'pointer',
} as const;
