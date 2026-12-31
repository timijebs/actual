import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import type { SharedBudget } from '@actual-app/core/server/shared-sync/app';
import {
  cleanCode,
  CODE_LENGTH,
} from '@actual-app/core/shared/guapwise-shared-sync';
import type { SyncProblem } from '@actual-app/core/shared/guapwise-shared-sync';
import { css } from '@emotion/css';

import { Link } from '#components/common/Link';
import { EditorButton, inputClass } from '#components/guapwise/TargetEditor';
import { gw } from '#components/guapwise/tokens';

import { forgetInvite, savedInvite } from './invite';
import { useSyncProblemText } from './syncText';

const field = css({ minHeight: 46, fontSize: 16 });
const codeField = css({
  minHeight: 52,
  fontSize: 22,
  letterSpacing: 4,
  textAlign: 'center',
  fontVariantNumeric: 'tabular-nums',
});
const textButton = css({
  alignSelf: 'flex-start',
  minHeight: 32,
  padding: 0,
  border: 0,
  background: 'none',
  color: gw.muted,
  font: 'inherit',
  fontSize: 13.5,
  textDecoration: 'underline',
  cursor: 'pointer',
  '&:hover': { color: gw.text },
  '&:disabled': { opacity: 0.5, cursor: 'default' },
});

const PRIVACY_PAGE = 'https://guapwise.eu/privacy.html';

/** The one field of each step is ready to type in. */
function focusField(field: HTMLInputElement | null) {
  field?.focus();
}

type Step = 'email' | 'code' | 'invite';

/**
 * Signing in with an email address and the code sent to it. The same few
 * steps make a new account and open an existing one: there is no password.
 */
export function EmailSignIn({
  url,
  intro,
  onSignedIn,
}: {
  url: string;
  intro?: ReactNode;
  onSignedIn: (budgets: SharedBudget[]) => Promise<void> | void;
}) {
  const { t } = useTranslation();
  const problemText = useSyncProblemText();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [ticket, setTicket] = useState('');
  const [code, setCode] = useState('');
  const [invite, setInvite] = useState(savedInvite);
  const [problem, setProblem] = useState<SyncProblem | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isSentAgain, setIsSentAgain] = useState(false);

  async function sendCode({ isAgain = false } = {}) {
    setIsBusy(true);
    setProblem(null);
    const answer = await send('guapwise/sync-send-code', {
      url,
      email: email.trim(),
    });
    setIsBusy(false);
    if ('problem' in answer) {
      setProblem(answer.problem);
      return;
    }
    setTicket(answer.ticket);
    setCode('');
    setIsSentAgain(isAgain);
    setStep('code');
  }

  async function signIn(typedCode: string) {
    setIsBusy(true);
    setProblem(null);
    const answer = await send('guapwise/sync-sign-in', {
      url,
      ticket,
      code: cleanCode(typedCode),
      invite: invite.trim() || undefined,
    });
    if ('problem' in answer) {
      setIsBusy(false);
      // Asked for only now, so that people who have an account never see it
      const isFirstAsk = answer.problem === 'invite-needed' && step === 'code';
      setProblem(isFirstAsk ? null : answer.problem);
      if (answer.problem === 'invite-needed') setStep('invite');
      return;
    }
    forgetInvite();
    await onSignedIn(answer.budgets);
    setIsBusy(false);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (isBusy) return;
    if (step === 'email') void sendCode();
    else void signIn(code);
  }

  const canContinue = {
    email: email.trim() !== '',
    code: cleanCode(code).length === CODE_LENGTH,
    invite: invite.trim() !== '',
  }[step];

  return (
    <form onSubmit={onSubmit}>
      <View style={{ gap: 12, fontSize: 14, lineHeight: 1.5, color: gw.text }}>
        {step === 'email' && intro && <span>{intro}</span>}
        {step === 'email' && (
          <label style={{ display: 'grid', gap: 6 }}>
            <Trans>Your email address</Trans>
            <input
              key="email"
              type="email"
              ref={focusField}
              autoComplete="email"
              className={`${inputClass} ${field}`}
              value={email}
              onChange={event => setEmail(event.target.value)}
            />
          </label>
        )}

        {step === 'code' && (
          <label style={{ display: 'grid', gap: 6 }}>
            <span style={{ overflowWrap: 'anywhere' }}>
              {isSentAgain ? (
                <Trans>
                  A new code is on its way to{' '}
                  <strong>{{ email: email.trim() } as never}</strong>.
                </Trans>
              ) : (
                <Trans>
                  Type the code we sent to{' '}
                  <strong>{{ email: email.trim() } as never}</strong>.
                </Trans>
              )}
            </span>
            <input
              key="code"
              type="text"
              inputMode="numeric"
              ref={focusField}
              autoComplete="one-time-code"
              aria-label={t('Code from the email')}
              className={`${inputClass} ${codeField}`}
              value={code}
              onChange={event => {
                const typed = event.target.value;
                setCode(typed);
                setProblem(null);
                // Pasted or filled in by the phone: nothing left to press
                if (cleanCode(typed).length === CODE_LENGTH && !isBusy) {
                  void signIn(typed);
                }
              }}
            />
          </label>
        )}

        {step === 'invite' && (
          <label style={{ display: 'grid', gap: 6 }}>
            <Trans>
              GuapWise is by invitation for now. Type your invitation code.
            </Trans>
            <input
              key="invite"
              type="text"
              ref={focusField}
              autoComplete="off"
              aria-label={t('Invitation code')}
              className={`${inputClass} ${field}`}
              value={invite}
              onChange={event => setInvite(event.target.value)}
            />
          </label>
        )}

        {problem && (
          <span role="alert" style={{ color: gw.red }}>
            {problemText(problem)}
          </span>
        )}

        <div style={{ display: 'flex' }}>
          <EditorButton
            isPrimary
            type="submit"
            isDisabled={isBusy || !canContinue}
          >
            {isBusy ? (
              <Trans>One moment…</Trans>
            ) : step === 'email' ? (
              <Trans>Send me a code</Trans>
            ) : (
              <Trans>Sign in</Trans>
            )}
          </EditorButton>
        </div>

        {step === 'email' && (
          <span style={{ color: gw.muted, fontSize: 13 }}>
            <Trans>
              No password. New here? The same steps make your account.
            </Trans>{' '}
            <Link variant="external" to={PRIVACY_PAGE} linkColor="muted">
              <Trans>What we keep</Trans>
            </Link>
          </span>
        )}
        {step === 'code' && (
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={textButton}
              disabled={isBusy}
              onClick={() => void sendCode({ isAgain: true })}
            >
              <Trans>Send a new code</Trans>
            </button>
            <button
              type="button"
              className={textButton}
              disabled={isBusy}
              onClick={() => {
                setProblem(null);
                setStep('email');
              }}
            >
              <Trans>Other email</Trans>
            </button>
          </div>
        )}
      </View>
    </form>
  );
}
