import { useState } from 'react';
import type { CSSProperties } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import {
  keyHint,
  PRICE_SOURCE_PREF,
  readPriceSource,
} from '@actual-app/core/shared/guapwise-holdings';
import type {
  PriceProblem,
  PriceSource as PriceSourceChoice,
} from '@actual-app/core/shared/guapwise-holdings';
import { css } from '@emotion/css';

import { useSelector } from '#redux';

import { EditorButton, Field, inputClass } from './TargetEditor';
import { gw } from './tokens';

const KEY = /^[A-Za-z0-9_-]{8,80}$/;

/** What went wrong when a price provider turned a request down. */
export function useProblemText() {
  const { t } = useTranslation();
  return (problem: PriceProblem | undefined) =>
    problem === 'bad-key'
      ? t(
          'Your price key was refused. Check it under Where prices come from, or switch back to Yahoo.',
        )
      : problem === 'limit'
        ? t(
            "Your price provider's free limit is used up for now. Prices stay as they were; try again later.",
          )
        : null;
}

/** The saved source (the default when none is saved). */
export function usePriceSource(): PriceSourceChoice {
  const saved = useSelector(state => state.prefs.synced[PRICE_SOURCE_PREF]);
  return readPriceSource(saved);
}

/**
 * Where prices come from: Yahoo with no key (fine for your own server), or
 * Twelve Data with a free key the user gets for themselves. GuapWise never
 * ships a key: a key is saved in the budget and passed on by the user's own
 * server.
 */
export function PriceSourceForm({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  const problemText = useProblemText();
  const current = usePriceSource();
  const [provider, setProvider] = useState(current.provider);
  const [keyText, setKeyText] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const saved = current.provider === 'twelvedata' ? current.key : '';
  const key = keyText.trim() || (provider === 'twelvedata' ? saved : '');
  const isValid = provider === 'yahoo' || KEY.test(key);
  const isChanged =
    provider !== current.provider ||
    (provider === 'twelvedata' && key !== saved);

  async function onSave() {
    setIsBusy(true);
    setMessage(null);
    try {
      const source: PriceSourceChoice =
        provider === 'twelvedata' ? { provider, key } : { provider };
      await send('guapwise/price-source-save', { source });
      setKeyText('');
      const result = await send('guapwise/market-refresh', { minAgeMs: 0 });
      setMessage(
        result.status === 'no-server'
          ? t(
              "Saved. This copy isn't connected to a GuapWise server, so prices load once it is.",
            )
          : result.status === 'failed'
            ? (problemText(result.problem) ??
              t("Saved, but some prices couldn't be fetched yet."))
            : t('Saved.'),
      );
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <form
      style={columnStyle}
      onSubmit={event => {
        event.preventDefault();
        if (isValid && isChanged) void onSave();
      }}
    >
      <h3 style={titleStyle}>
        <Trans>Where prices come from</Trans>
      </h3>

      <label style={optionStyle}>
        <input
          type="radio"
          name="price-source"
          checked={provider === 'yahoo'}
          onChange={() => setProvider('yahoo')}
          className={radioClass}
        />
        <span style={optionText}>
          <strong>
            <Trans>Yahoo, no key needed</Trans>
          </strong>
          <span style={noteStyle}>
            <Trans>
              Covers European and US shares, funds and crypto. It is an
              unofficial source meant for personal use, so it suits a server
              that is only yours.
            </Trans>
          </span>
        </span>
      </label>

      <label style={optionStyle}>
        <input
          type="radio"
          name="price-source"
          checked={provider === 'twelvedata'}
          onChange={() => setProvider('twelvedata')}
          className={radioClass}
        />
        <span style={optionText}>
          <strong>
            <Trans>Twelve Data, with your own free key</Trans>
          </strong>
          <span style={noteStyle}>
            <Trans>
              Free for your own use. The free plan covers US shares and funds
              and crypto, but not European exchanges, and allows 8 prices a
              minute and 800 a day.
            </Trans>
          </span>
        </span>
      </label>

      {provider === 'twelvedata' && (
        <>
          <Field label={t('Your Twelve Data key')}>
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              maxLength={80}
              value={keyText}
              placeholder={
                saved ? t('Saved, ending {{end}}', { end: keyHint(saved) }) : ''
              }
              onChange={event => setKeyText(event.target.value)}
              className={inputClass}
            />
          </Field>
          <span style={noteStyle}>
            <Trans>
              Make a free account at twelvedata.com and copy the key from its
              dashboard. GuapWise has no key of its own. Yours is saved in your
              budget, so your other devices get it too, and only your own server
              passes it on to Twelve Data.
            </Trans>
          </span>
        </>
      )}

      <span style={noteStyle}>
        <Trans>
          Changing the source clears the prices GuapWise remembered, and a
          holding found with the other source may need picking again, because
          tickers are written differently. The balance stays as it is until
          every price is known.
        </Trans>
      </span>

      {message && (
        <span role="status" style={{ ...noteStyle, color: gw.gold }}>
          {message}
        </span>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        <EditorButton onPress={onBack}>
          <Trans>Back</Trans>
        </EditorButton>
        <EditorButton
          type="submit"
          isPrimary
          isDisabled={isBusy || !isValid || !isChanged}
        >
          {isBusy ? <Trans>Checking…</Trans> : <Trans>Save</Trans>}
        </EditorButton>
      </div>
    </form>
  );
}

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
const optionStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: 10,
  fontSize: 14,
  color: gw.text,
  cursor: 'pointer',
};
const optionText: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 3,
  flex: 1,
  minWidth: 0,
};
const radioClass = css({ marginTop: 3, accentColor: gw.gold });
