import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import type { CarryOverSource } from '@actual-app/core/server/accounts/guapwise-carry-over';
import { css } from '@emotion/css';
import { useQueryClient } from '@tanstack/react-query';

import { useSyncAndDownloadMutation } from '#accounts/mutations';
import { useAccounts } from '#hooks/useAccounts';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { loadPrefs } from '#prefs/prefsSlice';
import { useDispatch } from '#redux';

import { errorText } from './errorText';
import { EditorButton, inputClass } from './TargetEditor';
import { gw } from './tokens';

/**
 * After starting again from a fresh import: copies the bank links and saved
 * forecasts of the old budget on this device, so the banks don't have to be
 * approved again. Shown while this budget has no bank links yet.
 */
export function CarryOverCard() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const syncAndDownload = useSyncAndDownloadMutation();
  const { data: accounts = [] } = useAccounts();
  const [done, setDone] = useSyncedPref('guapwise-carry-over-done');
  const hasLinks = accounts.some(account => account.account_sync_source);
  const isWanted = done !== 'true' && !hasLinks && accounts.length > 0;

  const [sources, setSources] = useState<CarryOverSource[]>([]);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isWanted) {
      return;
    }
    let isCurrent = true;
    void send('guapwise/carry-over-sources').then(list => {
      if (!isCurrent) return;
      const withLinks = list.filter(source => source.links.length > 0);
      setSources(withLinks);
      const first = withLinks[0];
      if (first) {
        setSourceId(first.id);
        setPicks(
          Object.fromEntries(
            first.links.map(link => [link.id, link.matchId ?? '']),
          ),
        );
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [isWanted]);

  const source = sources.find(each => each.id === sourceId) ?? null;
  if ((!isWanted || !source) && !result) {
    return null;
  }

  const pickSource = (id: string) => {
    const next = sources.find(each => each.id === id);
    setSourceId(id);
    setPicks(
      Object.fromEntries(
        (next?.links ?? []).map(link => [link.id, link.matchId ?? '']),
      ),
    );
  };

  const apply = async () => {
    if (!source) return;
    setIsSaving(true);
    setError(null);
    try {
      const outcome = await send('guapwise/carry-over-apply', {
        budgetId: source.id,
        accounts: Object.fromEntries(
          Object.entries(picks).map(([id, target]) => [id, target || null]),
        ),
        forecasts: true,
      });
      await dispatch(loadPrefs());
      await queryClient.invalidateQueries();
      setResult(
        t(
          'Done. Bank links brought over: {{accounts}}. Saved forecasts brought over: {{forecasts}}. Once everything looks right, you can delete "{{name}}".',
          {
            accounts: outcome.linked.length,
            forecasts: outcome.forecasts,
            name: source.name,
          },
        ),
      );
      setDone('true');
      if (outcome.linked.length > 0) {
        syncAndDownload.mutate({});
      }
    } catch (err) {
      setError(errorText(err, t('Something went wrong')));
    }
    setIsSaving(false);
  };

  return (
    <section
      aria-label={t('Bring over from my old budget')}
      className={css({
        boxSizing: 'border-box',
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: '14px 16px',
        borderRadius: 16,
        background: gw.surface,
        border: `1px solid ${gw.gold}`,
        color: gw.text,
        fontSize: 14,
        lineHeight: 1.45,
      })}
    >
      <div className={css({ fontSize: 16, fontWeight: 700 })}>
        <Trans>Bring over from my old budget</Trans>
      </div>
      {result ? (
        <>
          <div>{result}</div>
          <div>
            <EditorButton onPress={() => setResult(null)}>
              <Trans>Got it</Trans>
            </EditorButton>
          </div>
        </>
      ) : (
        source && (
          <>
            <div className={css({ color: gw.muted })}>
              <Trans>
                Copy your bank links and saved forecasts from a budget on this
                device, so you don't have to approve your banks again. Pick
                which account here each link belongs to.
              </Trans>
            </div>
            {sources.length > 1 && (
              <select
                aria-label={t('Old budget')}
                value={source.id}
                onChange={event => pickSource(event.target.value)}
                className={inputClass}
              >
                {sources.map(each => (
                  <option key={each.id} value={each.id}>
                    {each.name}
                  </option>
                ))}
              </select>
            )}
            {source.links.map(link => (
              <label
                key={link.id}
                className={css({
                  display: 'grid',
                  gridTemplateColumns: 'minmax(120px, 1fr) minmax(160px, 2fr)',
                  alignItems: 'center',
                  gap: 10,
                })}
              >
                <span>
                  {link.name}
                  {link.institution && link.institution !== link.name && (
                    <span className={css({ color: gw.muted })}>
                      {' '}
                      · {link.institution}
                    </span>
                  )}
                </span>
                <select
                  aria-label={t('Account for {{name}}', { name: link.name })}
                  value={picks[link.id] ?? ''}
                  onChange={event =>
                    setPicks(current => ({
                      ...current,
                      [link.id]: event.target.value,
                    }))
                  }
                  className={inputClass}
                >
                  <option value="">
                    <Trans>Leave it</Trans>
                  </option>
                  {accounts
                    .filter(account => !account.closed)
                    .map(account => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                </select>
              </label>
            ))}
            {source.forecasts > 0 && (
              <div className={css({ color: gw.muted })}>
                {source.forecasts === 1
                  ? t('Your saved forecast comes along too.')
                  : t('{{number}} saved forecasts come along too.', {
                      number: source.forecasts,
                    })}
              </div>
            )}
            {error && <div className={css({ color: gw.red })}>{error}</div>}
            <div className={css({ display: 'flex', gap: 8, maxWidth: 360 })}>
              <EditorButton onPress={() => setDone('true')}>
                <Trans>Not now</Trans>
              </EditorButton>
              <EditorButton
                isPrimary
                isDisabled={
                  isSaving || Object.values(picks).every(pick => !pick)
                }
                onPress={() => void apply()}
              >
                <Trans>Bring over</Trans>
              </EditorButton>
            </div>
          </>
        )
      )}
    </section>
  );
}
