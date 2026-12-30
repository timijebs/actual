import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { send } from '@actual-app/core/platform/client/connection';
import { currencies, getCurrency } from '@actual-app/core/shared/currencies';
import {
  convertCents,
  isTracked,
  liveSymbols,
  parseDecimal,
  priceDigits,
  priceOf,
  STALE_MS,
  writeDecimal,
} from '@actual-app/core/shared/guapwise-holdings';
import type {
  Holding,
  PriceProblem,
} from '@actual-app/core/shared/guapwise-holdings';
import { getNumberFormat } from '@actual-app/core/shared/util';
import type { AccountEntity } from '@actual-app/core/types/models';
import { css } from '@emotion/css';
import { v4 as uuidv4 } from 'uuid';

import { FinancialText } from '#components/FinancialText';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { useSyncServerStatus } from '#hooks/useSyncServerStatus';

import { GwPopover } from './GwPopover';
import { ChevronDownIcon } from './PlanTable';
import { PriceSourceForm, usePriceSource, useProblemText } from './PriceSource';
import { EditorButton, Field, inputClass } from './TargetEditor';
import { gw, scrollAreaClass } from './tokens';
import { useBankText } from './useBankStatus';
import { formatIn, useFx } from './useCurrency';
import { useCanHaveHoldings, useHoldings } from './useHoldings';
import type { AccountHoldings } from './useHoldings';
import { useNow } from './useNow';

type Listing = {
  symbol: string;
  name: string;
  exchange: string;
  price: number;
  currency: string;
};

/** Money in any currency; the budget's own looks as it does elsewhere. */
function useMoney() {
  const format = useFormat();
  const { base } = useFx();
  const money = (cents: number, code: string) =>
    code === base ? format(cents, 'financial') : formatIn(cents, code);
  const priced = (price: number, code: string) =>
    price >= 1 || price === 0
      ? money(Math.round(price * 100), code)
      : tinyPrice(price, code);
  return { money, priced };
}

/** Prices below one keep enough digits to mean something. */
function tinyPrice(price: number, code: string): string {
  const { symbol, symbolFirst } = getCurrency(code);
  const digits = price.toFixed(priceDigits(price));
  if (!symbol) return `${digits} ${code}`;
  return symbolFirst ? `${symbol}${digits}` : `${digits}\u202F${symbol}`;
}

function useDecimals() {
  const separators = getNumberFormat();
  return {
    parse: (typed: string) => parseDecimal(typed, separators),
    write: (value: number) => writeDecimal(value, separators),
  };
}

/** "Prices from 12:15", or since when they couldn't be refreshed. */
function usePriceAge({ holdings, checked, pricedAt }: AccountHoldings) {
  const { t } = useTranslation();
  const { time } = useBankText();
  const now = useNow().getTime();
  if (liveSymbols([holdings]).length === 0) return null;
  if (checked == null || pricedAt == null) {
    return { isStale: false, text: t('No prices yet') };
  }
  const days = Math.floor((now - checked) / STALE_MS);
  return days >= 1
    ? {
        isStale: true,
        text: t('Last priced {{count}} days ago', { count: days }),
      }
    : {
        isStale: false,
        text: t('Prices from {{time}}', { time: time(pricedAt) }),
      };
}

/** The account header's Holdings button, for investments and the like. */
export function HoldingsButton({ account }: { account: AccountEntity }) {
  const canHave = useCanHaveHoldings(account);
  return canHave ? <HoldingsTrigger account={account} /> : null;
}

/** The phone register's version: one line above the transactions. */
export function MobileHoldings({ account }: { account: AccountEntity }) {
  const canHave = useCanHaveHoldings(account);
  return canHave ? (
    <div style={{ padding: '8px 12px 0' }}>
      <HoldingsTrigger account={account} isWide />
    </div>
  ) : null;
}

function HoldingsTrigger({
  account,
  isWide = false,
}: {
  account: AccountEntity;
  isWide?: boolean;
}) {
  const { t } = useTranslation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const data = useHoldings(account.id);
  const age = usePriceAge(data);

  const ageText = age && (
    <span
      style={{
        fontSize: 13,
        fontWeight: 400,
        color: age.isStale ? gw.gold : gw.muted,
      }}
    >
      {age.text}
    </span>
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        title={t('What this account holds')}
        onClick={() => setIsOpen(true)}
        className={isWide ? wideButtonClass : smallButtonClass}
      >
        <span>
          <Trans>Holdings</Trans>
        </span>
        {isWide && ageText}
        <ChevronDownIcon />
      </button>
      {!isWide && ageText}
      <HoldingsPopover
        account={account}
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
      />
    </>
  );
}

type HoldingsPopoverProps = {
  account: AccountEntity;
  triggerRef: RefObject<HTMLElement | null>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
};

/**
 * What an account holds and what it's worth: shares, funds and coins at
 * live or typed prices, plus the cash waiting in it.
 */
export function HoldingsPopover({
  account,
  triggerRef,
  isOpen,
  onOpenChange,
}: HoldingsPopoverProps) {
  const { isNarrowWidth, width } = useResponsive();
  return (
    <GwPopover
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement="bottom start"
      width={isNarrowWidth ? Math.min(width - 24, 460) : 460}
      style={{ padding: 18 }}
    >
      {isOpen && <HoldingsBody account={account} />}
    </GwPopover>
  );
}

type View =
  | { kind: 'list' }
  | { kind: 'add' }
  | { kind: 'source' }
  | { kind: 'edit'; id: string };

function HoldingsBody({ account }: { account: AccountEntity }) {
  const data = useHoldings(account.id);
  const [view, setView] = useState<View>({ kind: 'list' });
  const { holdings, save } = data;
  const onBack = () => setView({ kind: 'list' });

  if (!data.currency) {
    return (
      <div style={columnStyle}>
        <h3 style={titleStyle}>
          <Trans>Holdings</Trans>
        </h3>
        <span style={noteStyle}>
          <Trans>
            Pick your budget's own currency first, in Settings under Currency,
            so prices can be turned into it.
          </Trans>
        </span>
      </div>
    );
  }
  if (view.kind === 'source') return <PriceSourceForm onBack={onBack} />;
  if (view.kind === 'add') {
    return (
      <AddHolding
        currency={data.currency}
        accountId={account.id}
        onCancel={onBack}
        onAdd={holding => {
          void save({ ...holdings, holdings: [...holdings.holdings, holding] });
          onBack();
        }}
      />
    );
  }
  const edited =
    view.kind === 'edit'
      ? holdings.holdings.find(holding => holding.id === view.id)
      : null;
  if (edited) {
    return (
      <EditHolding
        holding={edited}
        accountId={account.id}
        data={data}
        onCancel={onBack}
        onSave={next => {
          void save({
            ...holdings,
            holdings: holdings.holdings.map(holding =>
              holding.id === next.id ? next : holding,
            ),
          });
          onBack();
        }}
        onRemove={() => {
          void save({
            ...holdings,
            holdings: holdings.holdings.filter(
              holding => holding.id !== edited.id,
            ),
          });
          onBack();
        }}
      />
    );
  }
  return (
    <HoldingsList
      account={account}
      data={data}
      onAdd={() => setView({ kind: 'add' })}
      onEdit={id => setView({ kind: 'edit', id })}
      onSource={() => setView({ kind: 'source' })}
    />
  );
}

function HoldingsList({
  account,
  data,
  onAdd,
  onEdit,
  onSource,
}: {
  account: AccountEntity;
  data: AccountHoldings;
  onAdd: () => void;
  onEdit: (id: string) => void;
  onSource: () => void;
}) {
  const { t } = useTranslation();
  const { money, priced } = useMoney();
  const { write } = useDecimals();
  const fx = useFx();
  const serverStatus = useSyncServerStatus();
  const { holdings, prices, currency, valuation } = data;
  const age = usePriceAge(data);
  const [refreshing, setRefreshing] = useState<'idle' | 'busy' | 'failed'>(
    'idle',
  );
  const [problem, setProblem] = useState<PriceProblem>();
  const problemText = useProblemText();
  const source = usePriceSource();
  const hasLive = liveSymbols([holdings]).length > 0;
  const tracked = isTracked(holdings);
  const isForeign = currency !== fx.base;

  const onRefresh = async () => {
    setRefreshing('busy');
    const result = await send('guapwise/market-refresh', { minAgeMs: 0 });
    setRefreshing(result.status === 'failed' ? 'failed' : 'idle');
    setProblem(result.problem);
  };

  return (
    <div style={columnStyle}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
        <h3 style={{ ...titleStyle, flex: 1, minWidth: 0 }}>
          {t('Holdings in {{account}}', { account: account.name })}
        </h3>
        {age && (
          <span
            style={{ fontSize: 12, color: age.isStale ? gw.gold : gw.muted }}
          >
            {age.text}
          </span>
        )}
      </div>

      {!tracked && (
        <span style={noteStyle}>
          <Trans>
            List your shares, funds or coins and the balance follows their
            prices by itself. Each day's move shows as one Market change row.
          </Trans>
        </span>
      )}

      {holdings.holdings.length > 0 && (
        <div
          className={scrollAreaClass}
          style={{
            display: 'flex',
            flexDirection: 'column',
            maxHeight: 320,
            overflowY: 'auto',
            margin: '0 -8px',
          }}
        >
          {holdings.holdings.map(holding => {
            const price = priceOf(holding, prices);
            const value = valuation.values[holding.id];
            return (
              <button
                key={holding.id}
                type="button"
                title={t('Change or remove')}
                onClick={() => onEdit(holding.id)}
                className={rowClass}
              >
                <span style={nameStyle}>
                  <span style={ellipsis}>{holding.name}</span>
                  <span style={{ ...ellipsis, ...subStyle }}>
                    {holding.symbol && `${holding.symbol} · `}
                    <PrivacyFilter>{write(holding.quantity)}</PrivacyFilter>
                    {' × '}
                    {price
                      ? priced(price.price, price.currency)
                      : t('no price yet')}
                    {holding.price != null && ` · ${t('typed by hand')}`}
                  </span>
                </span>
                <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                  {value == null ? (
                    '…'
                  ) : (
                    <PrivacyFilter>
                      <FinancialText>{money(value, currency)}</FinancialText>
                    </PrivacyFilter>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Starts over when undo or another device changes it. */}
      <CashLine
        key={`${holdings.cash?.amount}-${holdings.cash?.currency}`}
        data={data}
      />

      {tracked && (
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            borderTop: `1px solid ${gw.line}`,
            paddingTop: 12,
            fontWeight: 700,
          }}
        >
          <span>
            <Trans>Total</Trans>
          </span>
          <span style={{ textAlign: 'right' }}>
            {valuation.total == null ? (
              '…'
            ) : (
              <PrivacyFilter>
                <FinancialText style={{ fontSize: 17 }}>
                  {money(valuation.total, currency)}
                </FinancialText>
                {isForeign && (
                  <FinancialText style={{ ...subStyle, display: 'block' }}>
                    ≈ {money(fx.toBase(account.id, valuation.total), fx.base)}
                  </FinancialText>
                )}
              </PrivacyFilter>
            )}
          </span>
        </div>
      )}

      {tracked && valuation.total == null && (
        <span style={noteStyle}>
          <Trans>
            The balance stays as it is until every price and exchange rate is
            known.
          </Trans>
        </span>
      )}
      {hasLive && serverStatus !== 'online' && (
        <span style={{ ...noteStyle, color: gw.gold }}>
          {serverStatus === 'no-server' ? (
            <Trans>
              Live prices come through your GuapWise server, and this copy isn't
              connected to one. Prices typed by hand work without it.
            </Trans>
          ) : (
            <Trans>
              Your GuapWise server can't be reached right now, so prices stay as
              they were.
            </Trans>
          )}
        </span>
      )}
      {refreshing === 'failed' && (
        <span role="alert" style={{ ...noteStyle, color: gw.gold }}>
          {problemText(problem) ?? (
            <Trans>
              Some prices couldn't be fetched. They stay as they were; try again
              in a few minutes.
            </Trans>
          )}
        </span>
      )}
      {tracked && (
        <span style={noteStyle}>
          <Trans>
            Bought or sold? Move the money in or out as usual, then change how
            many you hold here.
          </Trans>
        </span>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        {hasLive && (
          <EditorButton
            isDisabled={refreshing === 'busy' || serverStatus !== 'online'}
            onPress={() => void onRefresh()}
          >
            {refreshing === 'busy' ? (
              <Trans>Refreshing…</Trans>
            ) : (
              <Trans>Refresh prices</Trans>
            )}
          </EditorButton>
        )}
        <EditorButton isPrimary onPress={onAdd}>
          <Trans>Add a holding</Trans>
        </EditorButton>
      </div>

      <button type="button" onClick={onSource} className={linkClass}>
        {source.provider === 'twelvedata' ? (
          <Trans>Prices from Twelve Data, with your key. Change</Trans>
        ) : (
          <Trans>Prices from Yahoo. Use your own price key instead</Trans>
        )}
      </button>
    </div>
  );
}

/** The cash waiting in the account, saved when leaving the field. */
function CashLine({ data }: { data: AccountHoldings }) {
  const { t } = useTranslation();
  const format = useFormat();
  const { holdings, currency, valuation, save } = data;
  const initial = valuation.cash == null ? '' : format.forEdit(valuation.cash);
  const [typed, setTyped] = useState(initial);

  const onSave = () => {
    if (typed.trim() === initial) return;
    const amount = typed.trim() === '' ? null : format.fromEdit(typed, null);
    if (amount == null && typed.trim() !== '') {
      setTyped(initial);
      return;
    }
    void save({
      ...holdings,
      cash: amount == null ? null : { amount, currency },
    });
  };

  return (
    <label
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        fontSize: 14,
      }}
    >
      <span style={{ flex: 1 }}>
        <Trans>Cash left in the account</Trans>
      </span>
      <PrivacyFilter>
        <input
          aria-label={t('Cash left in the account')}
          inputMode="decimal"
          value={typed}
          placeholder={format.forEdit(0)}
          onChange={event => setTyped(event.target.value)}
          onBlur={onSave}
          onKeyDown={event => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
          className={inputClass}
          style={{ width: 130, minHeight: 34, textAlign: 'right' }}
        />
      </PrivacyFilter>
      <span style={{ color: gw.muted }}>
        {getCurrency(currency).symbol || currency}
      </span>
    </label>
  );
}

/** What a quantity at a price comes to, in the account's currency. */
function useWorth(accountId: string, accountCurrency: string) {
  const fx = useFx();
  const own = fx.currencyOf(accountId);
  return (quantity: number | null, price: number | null, currency: string) =>
    quantity == null || price == null
      ? null
      : convertCents(quantity * price * 100, currency, accountCurrency, code =>
          own?.code === code ? fx.rateOn(accountId) : fx.codeRateOn(code),
        );
}

function AddHolding({
  accountId,
  currency,
  onCancel,
  onAdd,
}: {
  accountId: string;
  currency: string;
  onCancel: () => void;
  onAdd: (holding: Holding) => void;
}) {
  const { t } = useTranslation();
  const problemText = useProblemText();
  const { priced } = useMoney();
  const { parse } = useDecimals();
  const worthOf = useWorth(accountId, currency);
  const isOnline = useSyncServerStatus() === 'online';
  const [isManual, setIsManual] = useState(!isOnline);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{
    query: string;
    listings: Listing[];
    error: 'no-server' | 'failed' | null;
    problem?: PriceProblem;
  } | null>(null);
  const [picked, setPicked] = useState<Listing | null>(null);
  const [name, setName] = useState('');
  const [quantityText, setQuantityText] = useState('');
  const [priceText, setPriceText] = useState('');
  const [priceCurrency, setPriceCurrency] = useState(currency);

  const words = query.trim();
  useEffect(() => {
    if (isManual || words.length < 2) return;
    let isCurrent = true;
    // Wait for a pause in the typing before asking.
    const timer = setTimeout(async () => {
      const answer = await send('guapwise/price-search', {
        query: words,
        currency,
      });
      if (!isCurrent) return;
      const listings = 'results' in answer ? answer.results : [];
      setFound({
        query: words,
        listings,
        error: 'error' in answer ? answer.error : null,
        problem: 'error' in answer ? answer.problem : undefined,
      });
      setPicked(listings[0] ?? null);
    }, 400);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [words, isManual, currency]);

  const quantity = parse(quantityText);
  const typedPrice = parse(priceText);
  const isSearching = !isManual && words.length >= 2 && found?.query !== words;
  const listings = words.length >= 2 ? (found?.listings ?? []) : [];
  const listing = words.length >= 2 ? picked : null;
  const canAdd =
    quantity != null &&
    quantity > 0 &&
    (isManual
      ? name.trim() !== '' && typedPrice != null && typedPrice > 0
      : listing != null && !isSearching);
  const worth = isManual
    ? worthOf(quantity, typedPrice, priceCurrency)
    : listing && worthOf(quantity, listing.price, listing.currency);

  const onSubmit = () => {
    if (!canAdd || quantity == null) return;
    onAdd(
      isManual || !listing
        ? {
            id: uuidv4(),
            name: name.trim(),
            symbol: null,
            exchange: '',
            quantity,
            currency: priceCurrency,
            price: typedPrice,
          }
        : {
            id: uuidv4(),
            name: listing.name,
            symbol: listing.symbol,
            exchange: listing.exchange,
            quantity,
            currency: listing.currency,
            price: null,
          },
    );
  };

  return (
    <form
      onSubmit={event => {
        event.preventDefault();
        onSubmit();
      }}
      style={columnStyle}
    >
      <h3 style={titleStyle}>
        <Trans>Add a holding</Trans>
      </h3>

      {isManual ? (
        <>
          {!isOnline && (
            <span style={noteStyle}>
              <Trans>
                Searching for live prices needs your GuapWise server. Until it's
                connected, add holdings with a price you type.
              </Trans>
            </span>
          )}
          <Field label={t('Name')}>
            <input
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just opened this form
              autoFocus
              value={name}
              maxLength={80}
              onChange={event => setName(event.target.value)}
              className={inputClass}
            />
          </Field>
          <PriceFields
            price={priceText}
            onPrice={setPriceText}
            currency={priceCurrency}
            onCurrency={setPriceCurrency}
          />
        </>
      ) : (
        <>
          <Field label={t('Name, ticker or ISIN')}>
            <input
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just opened this form
              autoFocus
              value={query}
              maxLength={80}
              spellCheck={false}
              onChange={event => setQuery(event.target.value)}
              className={inputClass}
            />
          </Field>
          {isSearching && (
            <span style={noteStyle}>
              <Trans>Searching…</Trans>
            </span>
          )}
          {!isSearching &&
            found &&
            words.length >= 2 &&
            (listings.length > 0 ? (
              <div
                role="radiogroup"
                aria-label={t('Listings')}
                className={scrollAreaClass}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                  maxHeight: 250,
                  overflowY: 'auto',
                  margin: '0 -8px',
                }}
              >
                {listings.map(each => (
                  <label
                    key={each.symbol}
                    className={rowClass}
                    style={{
                      background:
                        each.symbol === listing?.symbol
                          ? gw.goldSoft
                          : undefined,
                    }}
                  >
                    <input
                      type="radio"
                      name="listing"
                      checked={each.symbol === listing?.symbol}
                      onChange={() => setPicked(each)}
                      style={{ accentColor: gw.gold, margin: 0 }}
                    />
                    <span style={nameStyle}>
                      <span style={ellipsis}>{each.name}</span>
                      <span style={{ ...ellipsis, ...subStyle }}>
                        {each.symbol}
                        {each.exchange && ` · ${each.exchange}`}
                        {` · ${each.currency}`}
                      </span>
                    </span>
                    <FinancialText style={{ whiteSpace: 'nowrap' }}>
                      {priced(each.price, each.currency)}
                    </FinancialText>
                  </label>
                ))}
              </div>
            ) : (
              <span style={noteStyle}>
                {found.error ? (
                  (problemText(found.problem) ?? (
                    <Trans>
                      Prices can't be reached right now. Try again in a few
                      minutes, or type a price by hand.
                    </Trans>
                  ))
                ) : (
                  <Trans>
                    Nothing found. Try the ticker or the ISIN, or type a price
                    by hand.
                  </Trans>
                )}
              </span>
            ))}
        </>
      )}

      <QuantityField
        value={quantityText}
        onChange={setQuantityText}
        worth={worth ?? null}
        currency={currency}
      />

      {isOnline && (
        <button
          type="button"
          onClick={() => setIsManual(!isManual)}
          className={linkClass}
        >
          {isManual ? (
            <Trans>Search for a live price instead</Trans>
          ) : (
            <Trans>Not listed anywhere? Type its price by hand</Trans>
          )}
        </button>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        <EditorButton onPress={onCancel}>
          <Trans>Cancel</Trans>
        </EditorButton>
        <EditorButton type="submit" isPrimary isDisabled={!canAdd}>
          <Trans>Add</Trans>
        </EditorButton>
      </div>
    </form>
  );
}

function EditHolding({
  holding,
  accountId,
  data,
  onCancel,
  onSave,
  onRemove,
}: {
  holding: Holding;
  accountId: string;
  data: AccountHoldings;
  onCancel: () => void;
  onSave: (holding: Holding) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const { priced } = useMoney();
  const { parse, write } = useDecimals();
  const worthOf = useWorth(accountId, data.currency);
  const live = holding.symbol ? data.prices[holding.symbol] : undefined;
  const [quantityText, setQuantityText] = useState(write(holding.quantity));
  const [isTyped, setIsTyped] = useState(holding.price != null);
  const [priceText, setPriceText] = useState(
    holding.price != null
      ? write(holding.price)
      : live
        ? write(live.price)
        : '',
  );
  const [priceCurrency, setPriceCurrency] = useState(holding.currency);

  const quantity = parse(quantityText);
  const typedPrice = parse(priceText);
  const canSave =
    quantity != null &&
    quantity > 0 &&
    (!isTyped || (typedPrice != null && typedPrice > 0));
  const worth = isTyped
    ? worthOf(quantity, typedPrice, priceCurrency)
    : worthOf(quantity, live?.price ?? null, live?.currency ?? '');

  return (
    <form
      onSubmit={event => {
        event.preventDefault();
        if (!canSave || quantity == null) return;
        onSave({
          ...holding,
          quantity,
          price: isTyped ? typedPrice : null,
          currency: isTyped
            ? priceCurrency
            : (live?.currency ?? holding.currency),
        });
      }}
      style={columnStyle}
    >
      <div>
        <h3 style={titleStyle}>{holding.name}</h3>
        {holding.symbol && (
          <span style={subStyle}>
            {holding.symbol}
            {holding.exchange && ` · ${holding.exchange}`}
          </span>
        )}
      </div>
      <QuantityField
        value={quantityText}
        onChange={setQuantityText}
        worth={worth}
        currency={data.currency}
        autoFocus
      />
      {holding.symbol && (
        <div role="radiogroup" aria-label={t('Price')} style={radioGroup}>
          <label style={radioRow}>
            <input
              type="radio"
              name="price"
              checked={!isTyped}
              onChange={() => setIsTyped(false)}
            />
            <span>
              <Trans>Live price</Trans>
              {live && (
                <span style={{ color: gw.muted }}>
                  {' · '}
                  {priced(live.price, live.currency)}
                </span>
              )}
            </span>
          </label>
          <label style={radioRow}>
            <input
              type="radio"
              name="price"
              checked={isTyped}
              onChange={() => setIsTyped(true)}
            />
            <Trans>A price I type</Trans>
          </label>
        </div>
      )}
      {isTyped && (
        <PriceFields
          price={priceText}
          onPrice={setPriceText}
          currency={priceCurrency}
          onCurrency={setPriceCurrency}
        />
      )}
      <button
        type="button"
        onClick={onRemove}
        className={linkClass}
        style={{ color: gw.red }}
      >
        <Trans>Remove this holding</Trans>
      </button>
      <div style={{ display: 'flex', gap: 8 }}>
        <EditorButton onPress={onCancel}>
          <Trans>Cancel</Trans>
        </EditorButton>
        <EditorButton type="submit" isPrimary isDisabled={!canSave}>
          <Trans>Save</Trans>
        </EditorButton>
      </div>
    </form>
  );
}

function QuantityField({
  value,
  onChange,
  worth,
  currency,
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  worth: number | null;
  currency: string;
  autoFocus?: boolean;
}) {
  const { t } = useTranslation();
  const { money } = useMoney();
  return (
    <Field label={t('How many')}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <input
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just opened this form
          autoFocus={autoFocus}
          inputMode="decimal"
          value={value}
          placeholder="0"
          onChange={event => onChange(event.target.value)}
          onFocus={event => event.target.select()}
          className={inputClass}
          style={{ flex: 1 }}
        />
        <span style={{ minWidth: 110, fontWeight: 400, textAlign: 'right' }}>
          {worth != null && (
            <PrivacyFilter>
              <FinancialText>= {money(worth, currency)}</FinancialText>
            </PrivacyFilter>
          )}
        </span>
      </span>
    </Field>
  );
}

function PriceFields({
  price,
  onPrice,
  currency,
  onCurrency,
}: {
  price: string;
  onPrice: (price: string) => void;
  currency: string;
  onCurrency: (currency: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <div style={{ display: 'flex', gap: 10 }}>
      <Box>
        <Field label={t('Price of one')}>
          <input
            inputMode="decimal"
            value={price}
            placeholder="0"
            onChange={event => onPrice(event.target.value)}
            className={inputClass}
          />
        </Field>
      </Box>
      <Box>
        <Field label={t('Currency')}>
          <select
            value={currency}
            onChange={event => onCurrency(event.target.value)}
            className={inputClass}
          >
            {currencies
              .filter(each => each.code !== '')
              .map(each => (
                <option key={each.code} value={each.code}>
                  {each.code} · {each.name}
                </option>
              ))}
          </select>
        </Field>
      </Box>
    </div>
  );
}

function Box({ children }: { children: ReactNode }) {
  return <div style={{ flex: 1, minWidth: 0 }}>{children}</div>;
}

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

const wideButtonClass = css({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  width: '100%',
  minHeight: 44,
  padding: '0 14px',
  borderRadius: 12,
  border: `1px solid ${gw.line}`,
  background: gw.surface,
  color: gw.text,
  font: 'inherit',
  fontSize: 15,
  fontWeight: 600,
  cursor: 'pointer',
  '& > span:first-of-type': { flex: 1, textAlign: 'left' },
});

const rowClass = css({
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  flexShrink: 0,
  minHeight: 48,
  padding: '6px 8px',
  border: 0,
  borderRadius: 8,
  background: 'transparent',
  color: gw.text,
  font: 'inherit',
  fontSize: 14,
  textAlign: 'left',
  cursor: 'pointer',
  '&:hover, &:focus-visible': { background: gw.surfaceRaised, outline: 'none' },
});

const linkClass = css({
  alignSelf: 'flex-start',
  padding: 0,
  border: 0,
  background: 'transparent',
  color: gw.lilac,
  font: 'inherit',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  '&:hover': { textDecoration: 'underline' },
});

const columnStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
};
const titleStyle: CSSProperties = { margin: 0, fontSize: 16, fontWeight: 600 };
const noteStyle: CSSProperties = {
  fontSize: 12,
  color: gw.muted,
  lineHeight: 1.45,
};
const subStyle: CSSProperties = {
  fontSize: 12,
  fontWeight: 400,
  color: gw.muted,
};
const nameStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  flex: 1,
  minWidth: 0,
};
const ellipsis: CSSProperties = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};
const radioGroup: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
};
const radioRow: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 14,
  color: gw.text,
  accentColor: gw.gold,
  cursor: 'pointer',
};
