import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { AnimatedLoading } from '@actual-app/components/icons/AnimatedLoading';
import { send, sendCatch } from '@actual-app/core/platform/client/connection';
import { matchReconnectedAccounts } from '@actual-app/core/shared/guapwise-bank-link';
import * as monthUtils from '@actual-app/core/shared/months';
import * as Platform from '@actual-app/core/shared/platform';
import type {
  AccountEntity,
  SyncServerEnableBankingAccount,
} from '@actual-app/core/types/models';
import { css } from '@emotion/css';
import { useQueryClient } from '@tanstack/react-query';

import { accountQueries } from '#accounts/queries';
import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import { useAvailableBanks } from '#components/modals/EnableBankingExternalMsgModal';
import {
  computeInitialLinkState,
  externalBalanceToInteger,
} from '#components/modals/SelectLinkedAccountsModal';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { COUNTRY_OPTIONS } from '#components/util/countries';
import { getCountryFromBrowser } from '#components/util/localeToCountry';
import { useAccounts } from '#hooks/useAccounts';
import { useEnableBankingStatus } from '#hooks/useEnableBankingStatus';
import { useFormat } from '#hooks/useFormat';
import { useGlobalPref } from '#hooks/useGlobalPref';
import { useLocalPref } from '#hooks/useLocalPref';
import { useSyncServerStatus } from '#hooks/useSyncServerStatus';
import { closeModal, pushModal } from '#modals/modalsSlice';
import type { Modal as ModalType } from '#modals/modalsSlice';
import { addNotification } from '#notifications/notificationsSlice';
import { useDispatch } from '#redux';

import { errorText } from './errorText';
import { EditorButton, inputClass } from './TargetEditor';
import { gw } from './tokens';
import { useBankLinks } from './useBankStatus';

type Props = Extract<ModalType, { name: 'guapwise-bank-link' }>['options'];

/** A bank link that was started but not finished: kept per budget. */
export type PendingBankLink = {
  state: string;
  authUrl: string;
  bank: { name: string; country: string };
  upgradingAccountId: string | null;
  startedAt: number;
};

/** How long the server keeps a finished bank approval. */
export const PENDING_LINK_MS = 30 * 60 * 1000;

const NEW_ON = 'new-on';
const NEW_OFF = 'new-off';
const SKIP = 'skip';

type Step =
  | { kind: 'pick' }
  | { kind: 'waiting'; pending: PendingBankLink; slow: boolean }
  | {
      kind: 'accounts';
      bank: { name: string; country: string };
      accounts: SyncServerEnableBankingAccount[];
    }
  | { kind: 'linking'; bank: { name: string; country: string } }
  | { kind: 'error'; message: string };

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** The accounts a finished approval brought, or why it failed. */
function readApproval(
  body: unknown,
):
  | { accounts: SyncServerEnableBankingAccount[] }
  | { pending: true }
  | { error: string } {
  const outer = (body ?? {}) as Record<string, unknown>;
  const data = (outer.data ?? outer) as Record<string, unknown>;
  if (data.pending === true) return { pending: true };
  const error = data.error ?? data.error_type;
  if (error) return { error: String(error) };
  const accounts = Array.isArray(data.accounts) ? data.accounts : [];
  return { accounts: accounts as SyncServerEnableBankingAccount[] };
}

/**
 * GuapWise's way to link a bank (or reconnect one): pick the bank, approve
 * at the bank, and GuapWise notices by itself. Then every account that one
 * approval covers can be linked at once, and each imports straight away.
 */
export function BankLinkModal({
  upgradingAccountId,
  reconnect,
  resume,
}: Props) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const serverStatus = useSyncServerStatus();
  const { configuredEnableBanking, isLoading: isStatusLoading } =
    useEnableBankingStatus();
  const [isJustSetUp, setIsJustSetUp] = useState(false);
  const [, setPending, clearPending] = useLocalPref('guapwise.pendingBankLink');
  const [step, setStep] = useState<Step>(
    resume
      ? { kind: 'waiting', pending: resume, slow: false }
      : { kind: 'pick' },
  );
  // Each wait gets a number; an older wait stops when a newer one starts.
  const waitRef = useRef(0);
  const stateRef = useRef<string | null>(null);

  const stopWaiting = () => {
    waitRef.current += 1;
    const state = stateRef.current;
    stateRef.current = null;
    if (state) {
      void sendCatch('enablebanking-poll-auth-stop', { state });
    }
  };

  const linkAndSync = async (
    bank: { name: string; country: string },
    links: Array<{
      externalAccount: SyncServerEnableBankingAccount;
      upgradingId?: string;
      offBudget?: boolean;
      startingDate?: string;
    }>,
    isReconnect: boolean,
  ) => {
    setStep({ kind: 'linking', bank });
    const results = await send('guapwise/link-bank-accounts', { links });
    clearPending();
    localStorage.removeItem('enablebanking_auth_state');
    void queryClient.invalidateQueries({ queryKey: accountQueries.lists() });
    dispatch(closeModal());
    const added = results.reduce((sum, each) => sum + each.added, 0);
    const failed = results.filter(each => each.error != null);
    const linked = results.length - failed.length;
    dispatch(
      addNotification({
        notification: {
          type: failed.length > 0 ? 'warning' : 'message',
          message: [
            isReconnect
              ? t('{{bank}} is reconnected.', { bank: bank.name })
              : linked === 1
                ? t('{{bank}}: 1 account linked.', { bank: bank.name })
                : t('{{bank}}: {{number}} accounts linked.', {
                    bank: bank.name,
                    number: linked,
                  }),
            added === 1
              ? t('1 new transaction came in.')
              : t('{{number}} new transactions came in.', { number: added }),
            ...failed.map(each =>
              t('One account is linked but could not import yet: {{reason}}', {
                reason: each.error,
              }),
            ),
          ].join(' '),
        },
      }),
    );
  };

  const onApproved = async (
    pending: PendingBankLink,
    accounts: SyncServerEnableBankingAccount[],
  ) => {
    stopWaiting();
    if (accounts.length === 0) {
      setStep({
        kind: 'error',
        message: t(
          'The bank sent no accounts. Try again, or pick another bank.',
        ),
      });
      return;
    }
    // A reconnect where every account finds its old partner needs nothing
    // more: renew them all and import.
    if (reconnect) {
      const { pairs, complete } = matchReconnectedAccounts(
        accounts,
        reconnect.links,
        reconnect.accountIds,
      );
      if (complete) {
        await linkAndSync(
          pending.bank,
          pairs.map(({ external, accountId }) => ({
            externalAccount: external,
            upgradingId: accountId,
          })),
          true,
        );
        return;
      }
    }
    setStep({ kind: 'accounts', bank: pending.bank, accounts });
  };

  // Waits for the bank, as long as it takes (up to half an hour), and picks
  // up an approval that finished while nobody was waiting.
  const waitForBank = async (pending: PendingBankLink) => {
    const myWait = ++waitRef.current;
    stateRef.current = pending.state;
    const isMine = () => waitRef.current === myWait;

    const peek = await sendCatch('enablebanking-poll-auth', {
      state: pending.state,
      peek: true,
    });
    if (!isMine()) return;
    const peeked = peek.error ? null : readApproval(peek.data);
    if (peeked && 'accounts' in peeked) {
      await onApproved(pending, peeked.accounts);
      return;
    }

    for (let attempt = 0; attempt < 8; attempt++) {
      if (!isMine()) return;
      if (Date.now() - pending.startedAt > PENDING_LINK_MS) break;
      const resp = await sendCatch('enablebanking-poll-auth', {
        state: pending.state,
      });
      if (!isMine()) return;
      if (resp.error) {
        // The connection dropped or timed out: look again shortly.
        await sleep(2000);
        continue;
      }
      const result = readApproval(resp.data);
      if ('accounts' in result) {
        await onApproved(pending, result.accounts);
        return;
      }
      if ('pending' in result) continue;
      if (/timed out|superseded|disconnected/i.test(result.error)) {
        if (/superseded/i.test(result.error)) return;
        setStep(current =>
          current.kind === 'waiting' ? { ...current, slow: true } : current,
        );
        continue;
      }
      setStep({ kind: 'error', message: result.error });
      return;
    }
    if (isMine()) {
      setStep({
        kind: 'error',
        message: t('The bank did not answer in time. Please start again.'),
      });
    }
  };

  // Coming back to this tab: maybe the bank finished while we were away.
  const waitingFor = step.kind === 'waiting' ? step.pending : null;
  const onVisible = useEffectEvent(async () => {
    if (document.visibilityState !== 'visible' || !waitingFor) return;
    const peek = await sendCatch('enablebanking-poll-auth', {
      state: waitingFor.state,
      peek: true,
    });
    const result = peek.error ? null : readApproval(peek.data);
    if (
      result &&
      'accounts' in result &&
      stateRef.current === waitingFor.state
    ) {
      await onApproved(waitingFor, result.accounts);
    }
  });
  const waitingState = waitingFor?.state ?? null;
  useEffect(() => {
    if (!waitingState) return;
    const handler = () => void onVisible();
    document.addEventListener('visibilitychange', handler);
    window.addEventListener('focus', handler);
    return () => {
      document.removeEventListener('visibilitychange', handler);
      window.removeEventListener('focus', handler);
    };
  }, [waitingState]);

  // A link picked up again starts waiting straight away; closing stops it.
  const onOpen = useEffectEvent(() => {
    if (resume) void waitForBank(resume);
  });
  const onUnmount = useEffectEvent(() => stopWaiting());
  useEffect(() => {
    onOpen();
    return () => onUnmount();
  }, []);

  const startAuth = async (
    bank: { name: string; country: string },
    maxConsentValidity: number | undefined,
    isBusiness: boolean,
  ) => {
    const redirectUrl = `${window.location.origin}/enablebanking/auth_callback`;
    const resp = await sendCatch('enablebanking-start-auth', {
      aspspId: bank.name,
      country: bank.country,
      redirectUrl,
      maxConsentValidity,
      psuType: isBusiness ? 'business' : 'personal',
      returnToApp: Platform.isNativeMobileApp,
    });
    const authData = resp.data;
    const authUrl: unknown = authData?.data?.url ?? authData?.url;
    const state: unknown = authData?.data?.state ?? authData?.state;
    const failure = resp.error?.message ?? authData?.error;
    if (failure || typeof authUrl !== 'string' || typeof state !== 'string') {
      setStep({
        kind: 'error',
        message: failure
          ? errorText(failure, t('The bank page could not be opened.'))
          : t('The bank page could not be opened. Please try again.'),
      });
      return;
    }
    // The page the bank sends you back to checks this.
    localStorage.setItem('enablebanking_auth_state', state);
    const pending: PendingBankLink = {
      state,
      authUrl,
      bank,
      upgradingAccountId: upgradingAccountId ?? null,
      startedAt: Date.now(),
    };
    setPending(pending);
    window.open(
      authUrl,
      'enablebanking-auth',
      'width=600,height=700,popup=yes',
    );
    setStep({ kind: 'waiting', pending, slow: false });
    void waitForBank(pending);
  };

  const onClose = () => {
    // Waiting stops, but the approval can still be picked up later from
    // the "Finish linking" note.
    stopWaiting();
  };

  const cancel = () => {
    stopWaiting();
    clearPending();
    dispatch(closeModal());
  };

  const title = reconnect
    ? t('Reconnect {{bank}}', { bank: reconnect.bank.name })
    : upgradingAccountId
      ? t('Link to bank')
      : t('Link a bank');

  return (
    <Modal
      name="guapwise-bank-link"
      onClose={onClose}
      containerProps={{ style: { width: 480, maxWidth: 'calc(100vw - 32px)' } }}
    >
      {({ state }) => (
        <>
          <ModalHeader
            title={title}
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {serverStatus !== 'online' ? (
              <Muted>
                <Trans>
                  Linking a bank needs your GuapWise server. Sign in to it and
                  try again.
                </Trans>
              </Muted>
            ) : isStatusLoading ? (
              <Waiting text={t('Checking bank sync…')} />
            ) : !configuredEnableBanking && !isJustSetUp ? (
              <NotSetUp onDone={() => setIsJustSetUp(true)} />
            ) : step.kind === 'pick' ? (
              <PickBank
                fixedBank={reconnect?.bank ?? null}
                onContinue={startAuth}
              />
            ) : step.kind === 'waiting' ? (
              <WaitForBank
                pending={step.pending}
                isSlow={step.slow}
                onReopen={() =>
                  window.open(
                    step.pending.authUrl,
                    'enablebanking-auth',
                    'width=600,height=700,popup=yes',
                  )
                }
                onStartAgain={() => {
                  stopWaiting();
                  clearPending();
                  setStep({ kind: 'pick' });
                }}
                onCancel={cancel}
              />
            ) : step.kind === 'accounts' ? (
              <PickAccounts
                bank={step.bank}
                accounts={step.accounts}
                upgradingAccountId={upgradingAccountId}
                onLink={links => void linkAndSync(step.bank, links, false)}
                onCancel={cancel}
              />
            ) : step.kind === 'linking' ? (
              <Waiting
                text={t('Linking and bringing in transactions from {{bank}}…', {
                  bank: step.bank.name,
                })}
              />
            ) : (
              <>
                <p style={{ margin: 0, color: gw.red, fontSize: 14 }}>
                  {step.message}
                </p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <EditorButton onPress={cancel}>
                    <Trans>Close</Trans>
                  </EditorButton>
                  <EditorButton
                    isPrimary
                    onPress={() => {
                      clearPending();
                      setStep({ kind: 'pick' });
                    }}
                  >
                    <Trans>Start again</Trans>
                  </EditorButton>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

function Muted({ children }: { children: ReactNode }) {
  return (
    <p style={{ margin: 0, color: gw.muted, fontSize: 14, lineHeight: 1.45 }}>
      {children}
    </p>
  );
}

function Waiting({ text }: { text: string }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '6px 0',
        color: gw.text,
        fontSize: 14,
      }}
    >
      <AnimatedLoading style={{ width: 18, height: 18, color: gw.gold }} />
      <span>{text}</span>
    </div>
  );
}

function NotSetUp({ onDone }: { onDone: () => void }) {
  const dispatch = useDispatch();
  return (
    <>
      <Muted>
        <Trans>
          Bank sync isn't set up on your server yet. Add your Enable Banking app
          once, then link your banks.
        </Trans>
      </Muted>
      <EditorButton
        isPrimary
        onPress={() =>
          dispatch(
            pushModal({
              modal: {
                name: 'enablebanking-init',
                options: { onSuccess: onDone },
              },
            }),
          )
        }
      >
        <Trans>Set up bank sync</Trans>
      </EditorButton>
    </>
  );
}

const linkClass = css({
  padding: 0,
  border: 0,
  background: 'transparent',
  color: gw.lilac,
  font: 'inherit',
  fontSize: 13,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  cursor: 'pointer',
  '&:hover': { color: gw.text },
});

const bankButtonClass = css({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  width: '100%',
  minHeight: 36,
  padding: '0 12px',
  borderRadius: 8,
  border: `1px solid ${gw.line}`,
  background: gw.surfaceRaised,
  color: gw.text,
  font: 'inherit',
  fontSize: 14,
  textAlign: 'left',
  cursor: 'pointer',
  '&:hover': { background: gw.tile },
});

function PickBank({
  fixedBank,
  onContinue,
}: {
  fixedBank: { name: string; country: string } | null;
  onContinue: (
    bank: { name: string; country: string },
    maxConsentValidity: number | undefined,
    isBusiness: boolean,
  ) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [language] = useGlobalPref('language');
  const [country, setCountry] = useState<string>(
    () =>
      fixedBank?.country ??
      getCountryFromBrowser(
        new Intl.DateTimeFormat().resolvedOptions().timeZone || '',
        language || navigator.language || 'en-US',
        COUNTRY_OPTIONS,
      ) ??
      'FR',
  );
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<string | null>(
    fixedBank ? `${fixedBank.country}:${fixedBank.name}` : null,
  );
  const [isBusiness, setIsBusiness] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const banks = useAvailableBanks(fixedBank ? undefined : country);

  const pickedBank = picked
    ? {
        country: picked.slice(0, picked.indexOf(':')),
        name: picked.slice(picked.indexOf(':') + 1),
      }
    : null;
  const query = search.trim().toLowerCase();
  const matches = banks.data
    .filter(bank => !query || bank.name.toLowerCase().includes(query))
    .slice(0, 6);

  const start = async () => {
    if (!pickedBank) return;
    setIsStarting(true);
    const option = banks.data.find(bank => bank.id === picked);
    try {
      await onContinue(pickedBank, option?.maxConsentValidity, isBusiness);
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <>
      {fixedBank ? (
        <Muted>
          <Trans>
            Your bank asks you to approve GuapWise's access again from time to
            time. Your accounts and transactions stay as they are.
          </Trans>
        </Muted>
      ) : (
        <>
          <label style={fieldStyle}>
            <span style={labelStyle}>
              <Trans>Country</Trans>
            </span>
            <select
              className={inputClass}
              value={country}
              onChange={event => {
                setCountry(event.target.value);
                setPicked(null);
              }}
            >
              {COUNTRY_OPTIONS.map(option => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </label>
          <label style={fieldStyle}>
            <span style={labelStyle}>
              <Trans>Bank</Trans>
            </span>
            {pickedBank ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{ flex: 1, fontWeight: 600, fontSize: 15 }}
                  data-testid="picked-bank"
                >
                  {pickedBank.name}
                </span>
                <button
                  type="button"
                  className={linkClass}
                  onClick={() => setPicked(null)}
                >
                  <Trans>Change</Trans>
                </button>
              </div>
            ) : (
              <input
                className={inputClass}
                // oxlint-disable-next-line jsx-a11y/no-autofocus -- the one field to fill
                autoFocus
                placeholder={t("Type your bank's name")}
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
            )}
          </label>
          {!pickedBank &&
            (banks.isError ? (
              <p style={{ margin: 0, color: gw.red, fontSize: 13 }}>
                {t('The list of banks could not be loaded: {{reason}}', {
                  reason: banks.errorMessage ?? t('unknown error'),
                })}
              </p>
            ) : banks.isLoading ? (
              <Waiting text={t('Loading banks…')} />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {matches.map(bank => (
                  <button
                    key={bank.id}
                    type="button"
                    className={bankButtonClass}
                    onClick={() => setPicked(bank.id)}
                  >
                    {bank.name}
                  </button>
                ))}
                {matches.length === 0 && (
                  <Muted>
                    <Trans>No bank by that name in this country.</Trans>
                  </Muted>
                )}
              </div>
            ))}
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 14,
              color: gw.muted,
            }}
          >
            <input
              type="checkbox"
              checked={isBusiness}
              onChange={event => setIsBusiness(event.target.checked)}
            />
            <Trans>It's a business account</Trans>
          </label>
        </>
      )}
      <Muted>
        <Trans>
          Your bank opens in a new window. Enable Banking, a separate service,
          gets read-only access: it can see transactions but can never move
          money.
        </Trans>
      </Muted>
      <EditorButton
        isPrimary
        isDisabled={!pickedBank || isStarting}
        onPress={() => void start()}
      >
        {pickedBank
          ? t('Continue to {{bank}}', { bank: pickedBank.name })
          : t('Pick your bank')}
      </EditorButton>
    </>
  );
}

function WaitForBank({
  pending,
  isSlow,
  onReopen,
  onStartAgain,
  onCancel,
}: {
  pending: PendingBankLink;
  isSlow: boolean;
  onReopen: () => void;
  onStartAgain: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Waiting text={t('Waiting for {{bank}}…', { bank: pending.bank.name })} />
      <Muted>
        {isSlow
          ? t(
              'Still waiting. Once you approve at your bank, this carries on by itself.',
            )
          : t(
              'Approve access in the window that opened. This carries on by itself once you are done, even if you come back later.',
            )}
      </Muted>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <button type="button" className={linkClass} onClick={onReopen}>
          <Trans>Open the bank page again</Trans>
        </button>
        <button type="button" className={linkClass} onClick={onStartAgain}>
          <Trans>Pick another bank</Trans>
        </button>
      </div>
      <EditorButton onPress={onCancel}>
        <Trans>Cancel</Trans>
      </EditorButton>
    </>
  );
}

type LinkRequest = {
  externalAccount: SyncServerEnableBankingAccount;
  upgradingId?: string;
  offBudget?: boolean;
  startingDate?: string;
};

function PickAccounts({
  bank,
  accounts,
  upgradingAccountId,
  onLink,
  onCancel,
}: {
  bank: { name: string; country: string };
  accounts: SyncServerEnableBankingAccount[];
  upgradingAccountId: string | undefined;
  onLink: (links: LinkRequest[]) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const { data: allAccounts = [] } = useAccounts();
  const links = useBankLinks();
  const localAccounts = allAccounts.filter(
    account =>
      !account.closed &&
      (account.account_sync_source == null ||
        account.account_sync_source === 'enableBanking'),
  );
  const upgradingBalance = useAccountBalance(upgradingAccountId);
  const [choices, setChoices] = useState<Record<string, string> | null>(null);
  const [dates, setDates] = useState<Record<string, string>>({});

  // First guess: the accounts linked before, the account this started
  // from, and otherwise a new account (or nothing, when linking one account).
  const initial = (): Record<string, string> => {
    const { initiallyChosenAccounts } = computeInitialLinkState(
      localAccounts,
      accounts,
      upgradingAccountId,
      links,
    );
    // Linking one account but the bank shared several: the one whose
    // balance is closest is most likely it.
    if (
      upgradingAccountId &&
      !Object.values(initiallyChosenAccounts).includes(upgradingAccountId)
    ) {
      const closest = accounts
        .filter(account => initiallyChosenAccounts[account.account_id] == null)
        .map(account => ({
          id: account.account_id,
          gap: Math.abs(
            (externalBalanceToInteger(account.balance, 'enableBanking') ?? 0) -
              upgradingBalance,
          ),
        }))
        .sort((a, b) => a.gap - b.gap)[0];
      if (closest) initiallyChosenAccounts[closest.id] = upgradingAccountId;
    }
    return Object.fromEntries(
      accounts.map(account => [
        account.account_id,
        initiallyChosenAccounts[account.account_id] ??
          (upgradingAccountId ? SKIP : NEW_ON),
      ]),
    );
  };
  const chosen = choices ?? initial();
  const taken = new Set(Object.values(chosen));

  const requests: LinkRequest[] = accounts.flatMap(account => {
    const choice = chosen[account.account_id];
    if (!choice || choice === SKIP) return [];
    return [
      {
        externalAccount: account,
        upgradingId:
          choice === NEW_ON || choice === NEW_OFF ? undefined : choice,
        offBudget: choice === NEW_OFF,
        startingDate: dates[account.account_id],
      },
    ];
  });

  return (
    <>
      <Muted>
        {accounts.length === 1
          ? t('{{bank}} shared this account. Choose where it goes.', {
              bank: bank.name,
            })
          : t(
              '{{bank}} shared {{number}} accounts with one approval. Choose where each one goes.',
              { bank: bank.name, number: accounts.length },
            )}
      </Muted>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {accounts.map(account => (
          <AccountChoice
            key={account.account_id}
            account={account}
            choice={chosen[account.account_id] ?? SKIP}
            localAccounts={localAccounts.filter(
              local =>
                local.id === chosen[account.account_id] || !taken.has(local.id),
            )}
            startDate={dates[account.account_id]}
            onChoose={value =>
              setChoices({ ...chosen, [account.account_id]: value })
            }
            onStartDate={value =>
              setDates({ ...dates, [account.account_id]: value })
            }
          />
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <EditorButton onPress={onCancel}>
          <Trans>Cancel</Trans>
        </EditorButton>
        <EditorButton
          isPrimary
          isDisabled={requests.length === 0}
          onPress={() => onLink(requests)}
        >
          {requests.length > 1
            ? t('Link {{number}} and sync', { number: requests.length })
            : t('Link and sync')}
        </EditorButton>
      </div>
    </>
  );
}

function AccountChoice({
  account,
  choice,
  localAccounts,
  startDate,
  onChoose,
  onStartDate,
}: {
  account: SyncServerEnableBankingAccount;
  choice: string;
  localAccounts: AccountEntity[];
  startDate: string | undefined;
  onChoose: (value: string) => void;
  onStartDate: (value: string) => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const balance = externalBalanceToInteger(account.balance, 'enableBanking');
  const iban = account.iban ? `···${account.iban.slice(-4)}` : null;
  const isLinked = choice !== SKIP;
  const existingId = choice === NEW_ON || choice === NEW_OFF ? null : choice;
  const defaultDate = useStartDate(isLinked ? existingId : null, isLinked);
  const [isEditingDate, setIsEditingDate] = useState(false);
  const shownDate = startDate ?? defaultDate;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: 12,
        borderRadius: 12,
        background: gw.surfaceRaised,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontWeight: 600, fontSize: 14 }}>
          {account.name}
          {iban && (
            <span style={{ color: gw.muted, fontWeight: 400 }}> {iban}</span>
          )}
        </span>
        {balance != null && (
          <span style={{ fontVariantNumeric: 'tabular-nums', fontSize: 14 }}>
            <PrivacyFilter>{format(balance, 'financial')}</PrivacyFilter>
          </span>
        )}
      </div>
      <select
        className={inputClass}
        aria-label={t('Where {{name}} goes', { name: account.name })}
        value={choice}
        onChange={event => onChoose(event.target.value)}
      >
        <option value={NEW_ON}>
          <Trans>New account</Trans>
        </option>
        <option value={NEW_OFF}>
          <Trans>New tracking account</Trans>
        </option>
        {localAccounts.length > 0 && (
          <optgroup label={t('Your accounts')}>
            {localAccounts.map(local => (
              <option key={local.id} value={local.id}>
                {local.name}
              </option>
            ))}
          </optgroup>
        )}
        <option value={SKIP}>{t("Don't link")}</option>
      </select>
      {isLinked && shownDate && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 13,
            color: gw.muted,
          }}
        >
          {isEditingDate ? (
            <>
              <span>
                <Trans>Bring in transactions from</Trans>
              </span>
              <input
                type="date"
                className={inputClass}
                style={{ width: 160, minHeight: 30 }}
                value={shownDate}
                max={monthUtils.currentDay()}
                onChange={event => onStartDate(event.target.value)}
              />
            </>
          ) : (
            <>
              <span>
                {t('Brings in transactions from {{date}}', {
                  date: monthUtils.format(shownDate, 'd MMM yyyy'),
                })}
              </span>
              <button
                type="button"
                className={linkClass}
                onClick={() => setIsEditingDate(true)}
              >
                <Trans>Change</Trans>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** An account's balance today (0 until known, or without an account). */
function useAccountBalance(accountId: string | undefined) {
  const [balance, setBalance] = useState(0);
  useEffect(() => {
    if (!accountId) return;
    let isCurrent = true;
    void send('account-balance', {
      id: accountId,
      cutoff: monthUtils.currentDay(),
    }).then(value => {
      if (isCurrent) setBalance(value);
    });
    return () => {
      isCurrent = false;
    };
  }, [accountId]);
  return balance;
}

/** The day a link starts importing from, as the server works it out. */
function useStartDate(accountId: string | null, isWanted: boolean) {
  const [date, setDate] = useState<string | null>(null);
  useEffect(() => {
    if (!isWanted) return;
    let isCurrent = true;
    void send('guapwise/bank-sync-start-date', { accountId }).then(value => {
      if (isCurrent) setDate(value);
    });
    return () => {
      isCurrent = false;
    };
  }, [accountId, isWanted]);
  return date;
}

const fieldStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
} as const;

const labelStyle = {
  fontSize: 13,
  fontWeight: 600,
  color: gw.muted,
} as const;
