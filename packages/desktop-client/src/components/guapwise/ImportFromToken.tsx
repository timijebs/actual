import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button, ButtonWithLoading } from '@actual-app/components/button';
import { Input } from '@actual-app/components/input';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import { cleanToken } from '@actual-app/core/shared/guapwise-token-import';
import type {
  PlanChoice,
  TokenImportProblem,
} from '@actual-app/core/shared/guapwise-token-import';

import { importBudgetFromToken } from '#budgetfiles/budgetfilesSlice';
import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import { ImportProgress } from '#components/modals/manager/ImportProgress';
import { useNavigate } from '#hooks/useNavigate';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import { gw } from './tokens';

type Step = 'token' | 'pick' | 'importing';

function useProblemText() {
  const { t } = useTranslation();
  return (problem: TokenImportProblem | string): string => {
    switch (problem) {
      case 'bad-token':
        return t(
          'That token was not accepted. Copy it again (it is a long mix of letters and numbers, with nothing before or after it), or make a new one.',
        );
      case 'rate-limit':
        return t(
          'The old app only allows a limited number of requests an hour. Wait about an hour, then try again.',
        );
      case 'blocked':
        return t(
          'GuapWise could not reach the old app from here. If you have your own GuapWise server, sign in to it and try again: it can make the call for you. Otherwise, import a file instead.',
        );
      case 'unavailable':
        return t(
          'The old app is having a problem right now. Try again in a few minutes.',
        );
      case 'no-plans':
        return t('That token works, but there is no budget behind it.');
      default:
        return t(
          'Something went wrong while importing. Nothing was changed. Please try again.',
        );
    }
  };
}

function formatDate(iso: string | null, locale: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
}

/**
 * Pop-up: brings a whole budget over from the old app with a personal access
 * token. One paste, no file to export.
 */
export function ImportFromToken() {
  const { t, i18n } = useTranslation();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const problemText = useProblemText();
  const [step, setStep] = useState<Step>('token');
  const [raw, setRaw] = useState('');
  const [token, setToken] = useState('');
  const [plans, setPlans] = useState<PlanChoice[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onContinue() {
    const clean = cleanToken(raw);
    if (!clean) {
      setProblem('bad-token');
      return;
    }
    setBusy(true);
    setProblem(null);
    const result = await send('guapwise/old-app-plans', { token: clean });
    setBusy(false);
    if ('problem' in result) {
      setProblem(result.problem);
      return;
    }
    setToken(clean);
    setPlans(result.plans);
    setStep('pick');
  }

  async function onImport(planId: string) {
    setStep('importing');
    setProblem(null);
    const result = await dispatch(
      importBudgetFromToken({ token, planId }),
    ).unwrap();
    if (result.problem || result.error) {
      setProblem(result.problem ?? 'unknown');
      setStep('pick');
      return;
    }
    // The token is not needed any more.
    setToken('');
    setRaw('');
    void navigate('/budget');
  }

  const note = { color: gw.muted, lineHeight: 1.5 } as const;

  return (
    <Modal
      name="import-token"
      isDismissable={step !== 'importing'}
      containerProps={{ style: { width: 440 } }}
    >
      {({ state }) => (
        <>
          <ModalHeader
            title={t('Bring your budget over')}
            rightContent={
              step !== 'importing' && (
                <ModalCloseButton onPress={() => state.close()} />
              )
            }
          />
          <View
            style={{
              ...styles.smallText,
              lineHeight: 1.5,
              marginTop: 16,
              gap: 16,
            }}
          >
            {problem && (
              <View
                role="alert"
                style={{
                  color: gw.red,
                  gap: 10,
                  alignItems: 'flex-start',
                }}
              >
                <Text>{problemText(problem)}</Text>
                {problem === 'blocked' && (
                  <Button
                    onPress={() =>
                      dispatch(pushModal({ modal: { name: 'import-ynab5' } }))
                    }
                  >
                    <Trans>Import a file instead</Trans>
                  </Button>
                )}
              </View>
            )}

            {step === 'token' && (
              <>
                <Text>
                  {t(
                    'GuapWise can fetch your whole budget from your old app: accounts, categories, targets, scheduled payments and every transaction. All it needs is a personal access token, which works like a password for your old budget. GuapWise only reads with it and does not keep it. Delete the token in your old app once your budget is here.',
                  )}
                </Text>
                <View style={{ gap: 6 }}>
                  <Text style={{ fontWeight: 600 }}>
                    <Trans>How to get your token</Trans>
                  </Text>
                  <ol
                    style={{
                      margin: 0,
                      paddingLeft: 22,
                      ...note,
                      color: gw.text,
                    }}
                  >
                    <li>
                      <Trans>Sign in to your old app on the web.</Trans>
                    </li>
                    <li>
                      {t(
                        'Open Account Settings, then Developer Settings, then choose New Token.',
                      )}
                    </li>
                    <li>
                      {t(
                        'Type your password, and copy the long code it shows.',
                      )}
                    </li>
                    <li>
                      <Trans>Paste it below.</Trans>
                    </li>
                  </ol>
                </View>
                <Input
                  type="password"
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                  value={raw}
                  placeholder={t('Paste your token here')}
                  onChange={event => {
                    setRaw(event.target.value);
                    setProblem(null);
                  }}
                  onKeyDown={event => {
                    if (event.key === 'Enter' && raw.trim() && !busy) {
                      void onContinue();
                    }
                  }}
                />
                <Text style={note}>
                  {t(
                    'Your token is used once, to fetch your budget, and GuapWise does not keep it. When you are done, you can delete it in the same Developer Settings page so it stops working.',
                  )}
                </Text>
                <View
                  style={{
                    alignItems: 'flex-start',
                    flexDirection: 'row',
                    gap: 10,
                  }}
                >
                  <ButtonWithLoading
                    variant="primary"
                    isLoading={busy}
                    isDisabled={raw.trim() === ''}
                    onPress={onContinue}
                  >
                    <Trans>Continue</Trans>
                  </ButtonWithLoading>
                  <Button
                    onPress={() =>
                      dispatch(pushModal({ modal: { name: 'import-ynab5' } }))
                    }
                  >
                    <Trans>I have a file instead</Trans>
                  </Button>
                </View>
              </>
            )}

            {step === 'pick' && (
              <>
                <Text>
                  {plans.length === 1
                    ? t('Found your budget. Bring it over?')
                    : t('Found {{count}} budgets. Which one do you want?', {
                        count: plans.length,
                      })}
                </Text>
                <View style={{ gap: 8 }}>
                  {plans.map(plan => {
                    const changed = formatDate(
                      plan.lastModified,
                      i18n.language,
                    );
                    return (
                      <Button
                        key={plan.id}
                        style={{
                          padding: 12,
                          justifyContent: 'space-between',
                          textAlign: 'left',
                        }}
                        onPress={() => onImport(plan.id)}
                      >
                        <View style={{ alignItems: 'flex-start' }}>
                          <span style={{ fontWeight: 700 }}>{plan.name}</span>
                          {changed && (
                            <span style={{ color: gw.muted }}>
                              {t('Last changed {{date}}', { date: changed })}
                            </span>
                          )}
                        </View>
                        <span style={{ color: gw.gold, fontWeight: 600 }}>
                          <Trans>Import</Trans>
                        </span>
                      </Button>
                    );
                  })}
                </View>
                <Text style={note}>
                  {t(
                    'This creates a new budget in GuapWise. Your old app is not changed.',
                  )}
                </Text>
              </>
            )}

            {step === 'importing' && (
              <View style={{ alignItems: 'center', gap: 6 }}>
                <Text>
                  {t(
                    'Fetching your budget and bringing it over. This can take a minute for a long history.',
                  )}
                </Text>
                <ImportProgress />
              </View>
            )}
          </View>
        </>
      )}
    </Modal>
  );
}
