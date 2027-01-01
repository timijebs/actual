import { useRef, useState } from 'react';
import type { ComponentProps, RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import { currencies, getCurrency } from '@actual-app/core/shared/currencies';
import {
  emptyFxTable,
  fetchRates,
  rateOn,
  serializeAccountCurrency,
  withRateFrom,
} from '@actual-app/core/shared/guapwise-currency';
import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';
import { css } from '@emotion/css';
import { useQuery } from '@tanstack/react-query';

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

/**
 * Shows a rate the way people read it, from the stronger currency:
 * 1 € = ₦1,491.71, whichever of the two is the budget's.
 */
function rateText(base: string, code: string, rate: number): string {
  if (rate < 1) return rateText(code, base, 1 / rate);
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
 * The rate of today, also for a currency no account holds yet. `isLoading`
 * until it is known, or known to be out of reach.
 */
function useLatestRate(base: string, code: string) {
  const fx = useFx();
  const known = fx.codeRateOn(code);
  const today = monthUtils.currentDay();
  const { data, isLoading } = useQuery({
    queryKey: ['guapwise-latest-rate', base, code, today],
    enabled: base !== '' && code !== base && known == null,
    retry: false,
    staleTime: Infinity,
    queryFn: async () => {
      const from = monthUtils.subDays(today, 7);
      const table = await fetchRates(
        url => fetch(url),
        emptyFxTable(base),
        code,
        from,
        today,
      ).catch(() => null);
      return table ? rateOn(table, today) : null;
    },
  });
  return { rate: known ?? data ?? null, isLoading };
}

/** "1 € = ₦1,491.71" for a currency picked for an account, when known. */
export function LatestRate({ code }: { code: string }) {
  const { base } = useFx();
  const { rate } = useLatestRate(base, code);
  return rate == null ? null : rateText(base, code, rate);
}

/** Every currency an account can hold, the budget's own one marked. */
export function CurrencyOptions({ base }: { base: string }) {
  const { t } = useTranslation();
  return currencies
    .filter(currency => currency.code !== '')
    .map(currency => (
      <option key={currency.code} value={currency.code}>
        {currency.code} · {currency.name}
        {currency.code === base ? ` (${t('budget')})` : ''}
      </option>
    ));
}

/**
 * The account header's currency button. An account you budget from only
 * shows it once the budget has a second currency; before that the
 * account's right-click menu has it.
 */
export function AccountCurrencyButton({ account }: { account: AccountEntity }) {
  const { t } = useTranslation();
  const fx = useFx();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  if (account.closed || (!account.offbudget && fx.foreign.size === 0)) {
    return null;
  }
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

/** The form itself, in the pop-up or in a sheet on the phone. */
export function CurrencyForm({
  account,
  onOpenChange,
  hasTitle = true,
}: Pick<AccountCurrencyPopoverProps, 'account' | 'onOpenChange'> & {
  hasTitle?: boolean;
}) {
  const { t } = useTranslation();
  const fx = useFx();
  const store = useStore();
  const save = useSavePref();
  const current = fx.currencyOf(account.id);
  const base = fx.base;
  const [code, setCode] = useState(current?.code ?? base);
  const [ownRate, setOwnRate] = useState(current?.rate != null);
  // Typed from the stronger currency (1 € = 1,500), null until touched
  const [rateInput, setRateInput] = useState<string | null>(null);
  const { rate: latest, isLoading } = useLatestRate(base, code);
  const [convert, setConvert] = useState(true);
  const [state, setState] = useState<'idle' | 'saving' | 'no-rate'>('idle');

  if (!base) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {hasTitle && (
          <h3 style={titleStyle}>
            <Trans>Currency</Trans>
          </h3>
        )}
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
  const saved = changesCurrency ? null : (current?.rate ?? null);
  const isFlipped = (latest ?? saved ?? 1) < 1;
  const flip = (rate: number) => (isFlipped ? 1 / rate : rate);
  const shownRate =
    rateInput ??
    (saved != null ? String(Number(flip(saved).toPrecision(8))) : '');
  const typed = Number(shownRate.replace(/\s/g, '').replace(',', '.'));
  const hasTypedRate = Number.isFinite(typed) && typed > 0;
  const typedRate = rateInput == null && saved != null ? saved : flip(typed);
  const canSave = !isForeign || !ownRate || hasTypedRate;
  const baseName = getCurrency(base).name;
  const codeName = getCurrency(code).name;

  const onSave = async () => {
    setState('saving');
    const rate = ownRate && hasTypedRate ? typedRate : null;
    let value = '';
    if (isForeign) {
      value = serializeAccountCurrency(
        current && !changesCurrency
          ? // Payments until now keep the rate they were counted at
            withRateFrom(current, rate, monthUtils.currentDay(), base)
          : { code, rate, base },
      );
    }
    const willConvert = changesCurrency && convert;
    // Without a rate the budget can't count this money.
    if (isForeign && !ownRate) {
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
      {hasTitle && (
        <h3 style={titleStyle}>
          <Trans>Currency</Trans>
        </h3>
      )}
      <Field label={t('This account holds')}>
        <select
          value={code}
          onChange={event => {
            setCode(event.target.value);
            setRateInput(null);
            setState('idle');
          }}
          className={inputClass}
        >
          <CurrencyOptions base={base} />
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
                {t('1 {{currency}} =', { currency: isFlipped ? code : base })}
              </span>
              <input
                aria-label={t('Units of {{code}} for one {{base}}', {
                  code: isFlipped ? base : code,
                  base: isFlipped ? code : base,
                })}
                // Which way round it is typed depends on the rate of today
                disabled={isLoading}
                inputMode="decimal"
                value={shownRate}
                placeholder={
                  latest != null
                    ? String(Number(flip(latest).toPrecision(6)))
                    : '0'
                }
                onChange={event => setRateInput(event.target.value)}
                className={inputClass}
                style={{ minHeight: 34 }}
              />
              <span style={{ fontSize: 14 }}>{isFlipped ? base : code}</span>
            </div>
          )}
        </div>
      )}

      {isForeign &&
        !changesCurrency &&
        (rateInput != null || ownRate !== (saved != null)) && (
          <span style={noteStyle}>
            <Trans>Counts from today. Older payments keep their rate.</Trans>
          </span>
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
          ? account.offbudget
            ? t(
                'Amounts in this account stay in {{currency}}. Totals, net worth and the sidebar show them in {{base}}.',
                { currency: codeName, base: baseName },
              )
            : t(
                "You type {{currency}} here. Your budget counts each payment in {{base}}, at that day's rate.",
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
