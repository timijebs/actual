import { useEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Select } from '@actual-app/components/select';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { Toggle } from '@actual-app/components/toggle';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import type { AiProblem, AiScreen } from '@actual-app/core/server/ai/app';
import type { AiConnection } from '@actual-app/core/shared/guapwise-ai';

import { SettingsGroup } from '#components/settings/SettingsGroup';
import { SettingsRow } from '#components/settings/SettingsRow';
import { useAccounts } from '#hooks/useAccounts';

import {
  AiChanges,
  HiddenFromAi,
  MoneyRules,
  ThingsToAsk,
} from './ConnectAiPopups';
import { formatAgo } from './formatAgo';
import { gw } from './tokens';

type Ready = Extract<AiScreen, { address: string }>;

function useProblemText() {
  const { t } = useTranslation();
  return (problem: AiProblem): string => {
    switch (problem) {
      case 'no-server':
        return t(
          'This needs your own GuapWise server, so your AI can reach your budget.',
        );
      case 'old-server':
        return t(
          'Your server has an older version of GuapWise. Update it, then come back here.',
        );
      case 'offline':
        return t("Your server can't be reached right now.");
      case 'already-undone':
        return t('That change was undone already.');
      case 'forecast':
        return t(
          'You are in a forecast. Go back to your real budget to undo this.',
        );
      default:
        return t('Something went wrong. Please try again.');
    }
  };
}

/** Settings: links the user's own Claude or ChatGPT to this budget. */
export function ConnectAi() {
  const { t } = useTranslation();
  const problemText = useProblemText();
  const [screen, setScreen] = useState<AiScreen | null>(null);
  const [failure, setFailure] = useState<AiProblem | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    void send('guapwise/ai-status').then(status => {
      if (isCurrent) setScreen(status);
    });
    return () => {
      isCurrent = false;
    };
  }, [reload]);

  useEffect(() => {
    // Coming back from Claude after connecting: show it right away
    const onFocus = () => setReload(count => count + 1);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  /** Runs a change, then shows what the server has now. */
  const save = async (change: Promise<{ problem?: AiProblem }>) => {
    const { problem } = await change;
    setFailure(problem ?? null);
    setReload(count => count + 1);
    return problem == null;
  };

  const status = screen && 'address' in screen ? screen : null;

  const isUsable = status && !status.isEncrypted;

  return (
    <>
      <SettingsGroup
        title={t('Link Claude or ChatGPT')}
        description={
          <Trans>
            Ask your own AI about your money, or send it a photo of a receipt.
            It only changes things if you allow that.
          </Trans>
        }
      >
        {screen?.problem && (
          <SettingsRow
            title={
              screen.problem === 'no-server'
                ? t('Needs your own server')
                : t('Not available right now')
            }
            description={problemText(screen.problem)}
            control={
              screen.problem === 'no-server' ? undefined : (
                <Button onPress={() => setReload(count => count + 1)}>
                  <Trans>Try again</Trans>
                </Button>
              )
            }
          />
        )}
        {status?.isEncrypted && (
          <SettingsRow
            title={t('Not possible for this budget')}
            description={t(
              "It is end-to-end encrypted, so your server can't read it for an AI.",
            )}
          />
        )}
        {isUsable && <SwitchRow status={status} save={save} />}
        {isUsable && status.enabled && <AddressRow address={status.address} />}
        {failure && (
          <SettingsRow
            title={<span role="alert">{problemText(failure)}</span>}
          />
        )}
      </SettingsGroup>
      {isUsable && status.enabled && (
        <SettingsGroup title={t('What it may do')}>
          <AskRow />
          <ConnectionsRow connections={status.connections} save={save} />
          <HiddenRow status={status} save={save} />
          <RulesRow status={status} save={save} />
        </SettingsGroup>
      )}
      {/* Still there after switching off, to undo what was done */}
      {isUsable && (
        <SettingsGroup title={t('What it did')}>
          <ChangesRow problemText={problemText} />
        </SettingsGroup>
      )}
    </>
  );
}

type Save = (change: Promise<{ problem?: AiProblem }>) => Promise<boolean>;

function SwitchRow({ status, save }: { status: Ready; save: Save }) {
  const { t } = useTranslation();
  return (
    <SettingsRow
      title={t('Let an AI connect')}
      description={
        status.canSwitch
          ? t(
              'What your AI looks up goes to the company behind it. Switching this off cuts every connection at once.',
            )
          : t('Only an admin of this server can switch this.')
      }
      control={
        <Toggle
          id="guapwise-ai"
          aria-label={t('Let an AI connect')}
          isOn={status.enabled}
          isDisabled={!status.canSwitch}
          onToggle={enabled =>
            void save(send('guapwise/ai-set-enabled', { enabled }))
          }
        />
      }
    />
  );
}

/** AIs only connect to an address they can reach safely. */
function canBeReached(address: string) {
  return address.startsWith('https://');
}

/** Claude's own install link: opens "Add custom connector", already filled in. */
export function claudeConnectLink(address: string) {
  return `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=GuapWise&connectorUrl=${encodeURIComponent(address)}`;
}

function AddressRow({ address }: { address: string }) {
  const { t } = useTranslation();
  const [isCopied, setIsCopied] = useState(false);
  return (
    <SettingsRow
      title={t('Address for your AI')}
      control={
        <Button
          onPress={() => {
            void navigator.clipboard.writeText(address).then(() => {
              setIsCopied(true);
              setTimeout(() => setIsCopied(false), 2000);
            });
          }}
        >
          {isCopied ? <Trans>Copied</Trans> : <Trans>Copy</Trans>}
        </Button>
      }
    >
      <View style={{ gap: spacing.md, ...styles.smallText, lineHeight: 1.5 }}>
        <Text
          style={{
            userSelect: 'text',
            overflowWrap: 'anywhere',
            padding: '9px 12px',
            borderRadius: 11,
            background: gw.surfaceRaised,
            fontWeight: 600,
          }}
        >
          {address}
        </Text>
        {canBeReached(address) && (
          <View style={{ alignItems: 'flex-start' }}>
            <Button
              variant="primary"
              onPress={() =>
                window.open(
                  claudeConnectLink(address),
                  '_blank',
                  'noopener,noreferrer',
                )
              }
            >
              <Trans>Connect Claude</Trans>
            </Button>
          </View>
        )}
        {!canBeReached(address) && (
          <Text style={{ color: gw.red }}>
            <Trans>
              Claude and ChatGPT only accept an address that starts with https
              and that the internet can reach.
            </Trans>
          </Text>
        )}
        <Text style={{ color: gw.muted }}>
          <Trans>
            <strong>Claude:</strong> press the button, then Add. Or paste the
            address under Customize, Connectors. The free plan takes one.
          </Trans>
        </Text>
        <Text style={{ color: gw.muted }}>
          <Trans>
            <strong>ChatGPT:</strong> copy the address, open chatgpt.com/plugins
            on the web, press the plus, choose Add custom MCP server and paste
            it. Not every plan has this.
          </Trans>
        </Text>
        <Text style={{ color: gw.muted }}>
          <Trans>
            <strong>Gemini:</strong> on gemini.google.com open Settings,
            Connected Apps, Add a custom app. Google offers this only in the US,
            to adults, in English.
          </Trans>
        </Text>
        <Text style={{ color: gw.muted }}>
          <Trans>
            Then a GuapWise page opens. Sign in with your server password and
            choose what your AI may do.
          </Trans>
        </Text>
      </View>
    </SettingsRow>
  );
}

function ConnectionsRow({
  connections,
  save,
}: {
  connections: AiConnection[];
  save: Save;
}) {
  const { t } = useTranslation();
  return (
    <SettingsRow
      title={t('Connected')}
      description={
        connections.length === 0
          ? t('Nothing yet. A connection shows up here once you allow it.')
          : undefined
      }
    >
      {connections.length > 0 && (
        <View style={{ gap: spacing.sm }}>
          {connections.map(connection => (
            <ConnectionItem
              key={connection.id}
              connection={connection}
              save={save}
            />
          ))}
        </View>
      )}
    </SettingsRow>
  );
}

function ConnectionItem({
  connection: { id, name, host, permission, lastUsedAt },
  save,
}: {
  connection: AiConnection;
  save: Save;
}) {
  const { t, i18n } = useTranslation();
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 10,
        padding: '10px 12px',
        borderRadius: 11,
        background: gw.surfaceRaised,
      }}
    >
      <View style={{ flex: '1 1 150px', minWidth: 0, gap: 2 }}>
        <Text style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
          {name}
        </Text>
        <Text style={{ ...styles.smallText, color: gw.muted }}>
          {host === 'this computer' ? t('An app on a computer') : host}
          {' · '}
          {lastUsedAt
            ? t('used {{when}}', { when: formatAgo(lastUsedAt, i18n.language) })
            : t('not used yet')}
        </Text>
      </View>
      <Select
        value={permission}
        options={[
          ['look', t('Only look')],
          ['change', t('Look and change')],
        ]}
        onChange={value =>
          void save(
            send('guapwise/ai-set-permission', { id, permission: value }),
          )
        }
      />
      <Button
        aria-label={t('Disconnect {{name}}', { name })}
        onPress={() => void save(send('guapwise/ai-disconnect', { id }))}
      >
        <Trans>Disconnect</Trans>
      </Button>
    </View>
  );
}

/** A row whose button opens a small pop-up next to it. */
function PopUpRow({
  title,
  description,
  button,
  children,
}: {
  title: string;
  description: ReactNode;
  button: string;
  children: (popUp: {
    triggerRef: RefObject<HTMLButtonElement | null>;
    isOpen: boolean;
    onOpenChange: (isOpen: boolean) => void;
  }) => ReactNode;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  return (
    <SettingsRow
      title={title}
      description={description}
      control={
        <>
          <Button
            ref={triggerRef}
            aria-label={`${title}: ${button}`}
            onPress={() => setIsOpen(true)}
          >
            {button}
          </Button>
          {children({ triggerRef, isOpen, onOpenChange: setIsOpen })}
        </>
      }
    />
  );
}

function AskRow() {
  const { t } = useTranslation();
  return (
    <PopUpRow
      title={t('Things to ask')}
      description={t(
        'With "Look and change" it can also sort payments, schedule bills, tidy up categories and payees, and close an account. It asks you first.',
      )}
      button={t('Ideas')}
    >
      {popUp => <ThingsToAsk {...popUp} />}
    </PopUpRow>
  );
}

function HiddenRow({ status, save }: { status: Ready; save: Save }) {
  const { t } = useTranslation();
  const { data: accounts = [] } = useAccounts();
  const hidden = accounts.filter(({ id }) =>
    status.hiddenAccounts.includes(id),
  );
  return (
    <PopUpRow
      title={t('Hidden from AI')}
      description={
        hidden.length > 0
          ? hidden.map(({ name }) => name).join(', ')
          : t('Your AI sees every account. You can hide some from it.')
      }
      button={t('Choose')}
    >
      {popUp => (
        <HiddenFromAi
          {...popUp}
          accounts={accounts}
          hidden={status.hiddenAccounts}
          onSave={hiddenAccounts =>
            save(send('guapwise/ai-save-settings', { hiddenAccounts }))
          }
        />
      )}
    </PopUpRow>
  );
}

function RulesRow({ status, save }: { status: Ready; save: Save }) {
  const { t } = useTranslation();
  const rules = status.rules.trim();
  return (
    <PopUpRow
      title={t('My money rules')}
      description={
        rules ? (
          <span style={{ whiteSpace: 'pre-wrap' }}>
            {rules.length > 240 ? `${rules.slice(0, 240)}…` : rules}
          </span>
        ) : (
          t(
            'Tell your AI how you handle money. It reads this first, every time.',
          )
        )
      }
      button={rules ? t('Edit') : t('Write')}
    >
      {popUp => (
        <MoneyRules
          {...popUp}
          rules={status.rules}
          onSave={text =>
            save(send('guapwise/ai-save-settings', { rules: text }))
          }
        />
      )}
    </PopUpRow>
  );
}

function ChangesRow({
  problemText,
}: {
  problemText: (problem: AiProblem) => string;
}) {
  const { t } = useTranslation();
  return (
    <PopUpRow
      title={t('Changes made by AI')}
      description={t('Everything your AI changed, with an undo for each.')}
      button={t('Open')}
    >
      {popUp => <AiChanges {...popUp} problemText={problemText} />}
    </PopUpRow>
  );
}
