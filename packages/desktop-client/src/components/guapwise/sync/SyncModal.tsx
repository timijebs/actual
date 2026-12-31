import { useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { View } from '@actual-app/components/view';
import type { SharedBudget } from '@actual-app/core/server/shared-sync/app';
import type { SyncProblem } from '@actual-app/core/shared/guapwise-shared-sync';
import { css } from '@emotion/css';

import {
  closeAndDownloadBudget,
  closeBudget,
} from '#budgetfiles/budgetfilesSlice';
import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import { DEMO_BUDGET_ID } from '#components/guapwise/demo';
import { inputClass } from '#components/guapwise/TargetEditor';
import { gw } from '#components/guapwise/tokens';
import { useServerURL } from '#components/ServerContext';
import { useMetadataPref } from '#hooks/useMetadataPref';
import { addNotification } from '#notifications/notificationsSlice';
import { useDispatch, useSelector } from '#redux';

import { EmailSignIn } from './EmailSignIn';
import { useSharedServer } from './sharedServer';
import { useSyncProblemText } from './syncText';
import { useSharedSync } from './useSharedSync';

export type SyncModalOptions = { view: 'sign-in' | 'sign-out' | 'delete' };

const choice = css({
  display: 'grid',
  gap: 2,
  width: '100%',
  padding: '11px 14px',
  border: 0,
  borderRadius: 12,
  background: gw.tile,
  color: gw.text,
  font: 'inherit',
  fontSize: 14,
  textAlign: 'left',
  cursor: 'pointer',
  '&:hover:not(:disabled)': { background: gw.tileHover },
  '&:disabled': { opacity: 0.5, cursor: 'default' },
  '& strong': { overflowWrap: 'anywhere' },
  '& small': { fontSize: 13, color: gw.muted, lineHeight: 1.4 },
});
const goldChoice = css({
  background: gw.gold,
  color: gw.onGold,
  '&:hover:not(:disabled)': { background: gw.goldHover },
  '& small': { color: gw.onGold },
});

function Choice({
  title,
  note,
  isPrimary = false,
  isDisabled,
  onPress,
}: {
  title: ReactNode;
  note?: ReactNode;
  isPrimary?: boolean;
  isDisabled?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      className={isPrimary ? `${choice} ${goldChoice}` : choice}
      disabled={isDisabled}
      onClick={onPress}
    >
      <strong style={{ textAlign: note ? undefined : 'center' }}>
        {title}
      </strong>
      {note && <small>{note}</small>}
    </button>
  );
}

/** Pop-up: the same budget on laptop and phone, and the way out of it. */
export function SyncModal({ view }: SyncModalOptions) {
  const { t } = useTranslation();
  const titles = {
    'sign-in': t('Laptop and phone'),
    'sign-out': t('Sign out here?'),
    delete: t('Delete your account?'),
  };

  return (
    <Modal name="guapwise-sync" containerProps={{ style: { width: 360 } }}>
      {({ state }) => {
        const close = () => state.close();
        return (
          <>
            <ModalHeader
              title={titles[view]}
              rightContent={<ModalCloseButton onPress={close} />}
            />
            <View
              style={{
                gap: 14,
                marginTop: 12,
                fontSize: 14,
                lineHeight: 1.5,
                color: gw.text,
              }}
            >
              {view === 'sign-in' && <SignIn onDone={close} />}
              {view === 'sign-out' && <SignOut onDone={close} />}
              {view === 'delete' && <DeleteAccount onDone={close} />}
            </View>
          </>
        );
      }}
    </Modal>
  );
}

function Problem({ problem }: { problem: SyncProblem | null }) {
  const problemText = useSyncProblemText();
  return problem ? (
    <span role="alert" style={{ color: gw.red }}>
      {problemText(problem)}
    </span>
  ) : null;
}

function SignIn({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const server = useSharedServer();
  const serverURL = useServerURL();
  const { refresh, share } = useSharedSync();
  const [budgetId] = useMetadataPref('id');
  const [budgetName] = useMetadataPref('budgetName');
  const [cloudFileId] = useMetadataPref('cloudFileId');
  const [step, setStep] = useState<'sign-in' | 'choose' | 'sharing' | 'done'>(
    'sign-in',
  );
  const [budgets, setBudgets] = useState<SharedBudget[]>([]);
  const [problem, setProblem] = useState<SyncProblem | null>(null);
  const hasOwnBudget = Boolean(budgetId) && budgetId !== DEMO_BUDGET_ID;
  const localCount = useSelector(
    state =>
      (state.budgetfiles.allFiles ?? []).filter(file => 'id' in file).length,
  );

  async function shareThis() {
    setStep('sharing');
    setProblem(null);
    const failure = await share();
    setProblem(failure);
    setStep('done');
  }

  async function open({ cloudFileId }: SharedBudget) {
    onDone();
    await dispatch(closeAndDownloadBudget({ cloudFileId }));
  }

  async function onSignedIn(found: SharedBudget[]) {
    setBudgets(found);
    if (hasOwnBudget) {
      if (found.some(budget => budget.cloudFileId === cloudFileId)) {
        await refresh();
        setStep('done');
      } else if (found.length > 0) {
        await refresh();
        setStep('choose');
      } else {
        await shareThis();
      }
      return;
    }
    onDone();
    // The demo stays out of it
    if (budgetId) await dispatch(closeBudget());
    await refresh();
    if (found.length === 1 && localCount === 0) {
      await dispatch(
        closeAndDownloadBudget({ cloudFileId: found[0].cloudFileId }),
      );
    } else if (found.length === 0) {
      dispatch(
        addNotification({
          notification: {
            type: 'message',
            message: t(
              'You are signed in. The budget you start now will be on all your devices.',
            ),
          },
        }),
      );
    }
  }

  if (step === 'sign-in') {
    if (!server) return null;
    return (
      <EmailSignIn
        url={server.url}
        onSignedIn={onSignedIn}
        intro={
          <Trans>
            Sign in and see the same budget on every device. Free while GuapWise
            is in beta.
          </Trans>
        }
      />
    );
  }

  if (step === 'choose') {
    return (
      <>
        <span>
          <Trans>You already have a budget from another device.</Trans>
        </span>
        {budgets.map((budget, index) => (
          <Choice
            key={budget.cloudFileId}
            isPrimary={index === 0}
            title={t('Open {{name}}', { name: budget.name })}
            onPress={() => void open(budget)}
          />
        ))}
        <Choice
          title={t('Add {{name}} from this device', { name: budgetName })}
          note={t('You will have both, on every device.')}
          onPress={() => void shareThis()}
        />
      </>
    );
  }

  if (step === 'sharing') {
    return (
      <span role="status">
        <Trans>Copying your budget. This takes a moment…</Trans>
      </span>
    );
  }

  if (problem) {
    return (
      <>
        <Problem problem={problem} />
        <span>
          <Trans>
            Your budget is safe on this device, but not on the others yet.
          </Trans>
        </span>
        <Choice
          isPrimary
          title={t('Try again')}
          onPress={() => void shareThis()}
        />
      </>
    );
  }

  return (
    <>
      <span role="status">
        <Trans>
          Done. On your other device, open{' '}
          <strong>
            {
              {
                address: new URL(serverURL || window.location.href).host,
              } as never
            }
          </strong>{' '}
          and sign in with the same email.
        </Trans>
      </span>
      <Choice isPrimary title={t('Got it')} onPress={onDone} />
    </>
  );
}

function SignOut({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const problemText = useSyncProblemText();
  const { stop, removeFromDevice } = useSharedSync();
  const [problem, setProblem] = useState<SyncProblem | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  async function onKeep() {
    setIsBusy(true);
    const failure = await stop();
    setIsBusy(false);
    if (failure) setProblem(failure);
    else onDone();
  }

  async function onRemove() {
    // The budget closes first, and this pop-up with it
    onDone();
    const failure = await removeFromDevice();
    if (failure) {
      dispatch(
        addNotification({
          notification: {
            type: 'error',
            sticky: true,
            title: t('You are still signed in'),
            message: problemText(failure),
          },
        }),
      );
    }
  }

  return (
    <>
      <Choice
        isPrimary
        isDisabled={isBusy}
        title={t('Keep my budgets here')}
        note={t('They stay on this device, but no longer follow the others.')}
        onPress={() => void onKeep()}
      />
      <Choice
        isDisabled={isBusy}
        title={t('Remove them from this device')}
        note={t('For a borrowed computer. Your other devices keep them.')}
        onPress={() => void onRemove()}
      />
      <Problem problem={problem} />
    </>
  );
}

function DeleteAccount({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const { deleteAccount } = useSharedSync();
  const userName = useSelector(state => state.user.data?.userName ?? '');
  const [email, setEmail] = useState('');
  const [problem, setProblem] = useState<SyncProblem | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isTyped =
    email.trim().toLowerCase() === userName.toLowerCase() && userName !== '';

  async function onDelete() {
    setIsBusy(true);
    const failure = await deleteAccount(email.trim());
    setIsBusy(false);
    if (failure) {
      setProblem(failure);
      return;
    }
    onDone();
    dispatch(
      addNotification({
        notification: {
          type: 'message',
          message: t(
            'Your account is deleted. Your budgets are still on this device.',
          ),
        },
      }),
    );
  }

  return (
    <>
      <span>
        <Trans>
          This deletes your account and every budget on our server, for good.
          Our backups forget them within 14 days. The copies on your devices
          stay.
        </Trans>
      </span>
      <label style={{ display: 'grid', gap: 6 }}>
        <span style={{ overflowWrap: 'anywhere' }}>
          <Trans>
            To confirm, type <strong>{{ email: userName } as never}</strong>
          </Trans>
        </span>
        <input
          type="email"
          autoComplete="off"
          className={inputClass}
          value={email}
          onChange={event => setEmail(event.target.value)}
        />
      </label>
      <Problem problem={problem} />
      <button
        type="button"
        className={choice}
        style={{ background: gw.overButton, color: gw.white }}
        disabled={!isTyped || isBusy}
        onClick={() => void onDelete()}
      >
        <strong>
          <Trans>Delete my account</Trans>
        </strong>
      </button>
    </>
  );
}
