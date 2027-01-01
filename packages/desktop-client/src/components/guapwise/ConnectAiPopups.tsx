import { useEffect, useRef, useState } from 'react';
import type { FormEvent, RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import type { AiProblem } from '@actual-app/core/server/ai/app';
import { AI_MAX_RULES } from '@actual-app/core/shared/guapwise-ai';
import type { AiChangeInfo } from '@actual-app/core/shared/guapwise-ai';
import type { AccountEntity } from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { formatAgo } from './formatAgo';
import { GwPopover } from './GwPopover';
import { EditorButton } from './TargetEditor';
import { gw, scrollAreaClass } from './tokens';

type PopUp = {
  triggerRef: RefObject<HTMLButtonElement | null>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
};

const titleStyle = { margin: 0, fontSize: 15, fontWeight: 600 } as const;
const hintStyle = {
  margin: 0,
  fontSize: 13,
  lineHeight: 1.45,
  color: gw.muted,
} as const;
const columnStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
} as const;
const smallButtonClass = css({
  flexShrink: 0,
  minHeight: 32,
  padding: '0 12px',
  borderRadius: 8,
  border: 0,
  background: gw.tile,
  color: gw.text,
  font: 'inherit',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  '&:hover:not(:disabled)': { background: gw.tileHover },
  '&:disabled': { opacity: 0.5, cursor: 'default' },
});

/** Questions to start with, each with a button that copies it. */
export function ThingsToAsk(popUp: PopUp) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<string | null>(null);
  const questions = [
    t('How did last month go, and what should I change this month?'),
    t('Can I afford a phone of 400 before my next pay?'),
    t('I got paid. Help me give all of it a purpose.'),
    t('Sort the payments that have no category yet.'),
    t('Which subscriptions could I stop?'),
    t('What is the quickest way out of my debt?'),
    t('Schedule my rent, 650 on the 5th of every month.'),
    t('Tidy up my payees and hide the categories I never use.'),
  ];
  return (
    <GwPopover
      {...popUp}
      placement="bottom end"
      width={400}
      style={{ padding: 16 }}
    >
      <div style={columnStyle}>
        <h3 style={titleStyle}>
          <Trans>Things to ask your AI</Trans>
        </h3>
        <ul
          className={scrollAreaClass}
          style={{
            margin: 0,
            padding: 0,
            listStyle: 'none',
            maxHeight: 380,
            overflowY: 'auto',
          }}
        >
          {questions.map(question => (
            <li
              key={question}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '8px 4px 8px 0',
                borderTop: `1px solid ${gw.line}`,
                fontSize: 14,
                lineHeight: 1.4,
              }}
            >
              <span style={{ flex: 1, minWidth: 0 }}>{question}</span>
              <button
                type="button"
                aria-label={t('Copy: {{question}}', { question })}
                className={smallButtonClass}
                onClick={() =>
                  void navigator.clipboard
                    .writeText(question)
                    .then(() => setCopied(question))
                }
              >
                {copied === question ? (
                  <Trans>Copied</Trans>
                ) : (
                  <Trans>Copy</Trans>
                )}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </GwPopover>
  );
}

export function HiddenFromAi({
  accounts,
  hidden,
  onSave,
  ...popUp
}: PopUp & {
  accounts: AccountEntity[];
  hidden: string[];
  onSave: (hidden: string[]) => Promise<boolean>;
}) {
  return (
    <GwPopover
      {...popUp}
      placement="bottom end"
      width={320}
      style={{ padding: 16 }}
    >
      {popUp.isOpen && (
        <HiddenForm
          accounts={accounts}
          hidden={hidden}
          onSave={onSave}
          onDone={() => popUp.onOpenChange(false)}
        />
      )}
    </GwPopover>
  );
}

function HiddenForm({
  accounts,
  hidden,
  onSave,
  onDone,
}: {
  accounts: AccountEntity[];
  hidden: string[];
  onSave: (hidden: string[]) => Promise<boolean>;
  onDone: () => void;
}) {
  const [chosen, setChosen] = useState(hidden);
  // Closed accounts come last, but their past can be hidden too
  const sorted = [...accounts].sort((a, b) => a.closed - b.closed);
  return (
    <form
      style={columnStyle}
      onSubmit={event => {
        event.preventDefault();
        void onSave(chosen).then(isSaved => isSaved && onDone());
      }}
    >
      <h3 style={titleStyle}>
        <Trans>Hide accounts from AI</Trans>
      </h3>
      <p style={hintStyle}>
        <Trans>
          Your AI can't see or change what is in them. Your category totals
          still include them.
        </Trans>
      </p>
      <div
        className={scrollAreaClass}
        style={{ maxHeight: 260, overflowY: 'auto', colorScheme: 'dark' }}
      >
        {sorted.map(account => (
          <label
            key={account.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              minHeight: 34,
              fontSize: 14,
              cursor: 'pointer',
              accentColor: gw.gold,
              color: account.closed ? gw.muted : gw.text,
            }}
          >
            <input
              type="checkbox"
              checked={chosen.includes(account.id)}
              onChange={event =>
                setChosen(
                  event.target.checked
                    ? [...chosen, account.id]
                    : chosen.filter(id => id !== account.id),
                )
              }
            />
            {account.closed ? (
              <Trans>{{ name: account.name }} (closed)</Trans>
            ) : (
              account.name
            )}
          </label>
        ))}
      </div>
      <FormButtons onCancel={onDone} />
    </form>
  );
}

function FormButtons({ onCancel }: { onCancel: () => void }) {
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <EditorButton onPress={onCancel}>
        <Trans>Cancel</Trans>
      </EditorButton>
      <EditorButton isPrimary type="submit">
        <Trans>Save</Trans>
      </EditorButton>
    </div>
  );
}

export function MoneyRules({
  rules,
  onSave,
  ...popUp
}: PopUp & {
  rules: string;
  onSave: (rules: string) => Promise<boolean>;
}) {
  return (
    <GwPopover
      {...popUp}
      placement="bottom end"
      width={380}
      style={{ padding: 16 }}
    >
      {popUp.isOpen && (
        <RulesForm
          rules={rules}
          onSave={onSave}
          onDone={() => popUp.onOpenChange(false)}
        />
      )}
    </GwPopover>
  );
}

function RulesForm({
  rules,
  onSave,
  onDone,
}: {
  rules: string;
  onSave: (rules: string) => Promise<boolean>;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(rules);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void onSave(draft.trim()).then(isSaved => isSaved && onDone());
  };
  return (
    <form style={columnStyle} onSubmit={onSubmit}>
      <h3 style={titleStyle}>
        <Trans>My money rules</Trans>
      </h3>
      <textarea
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just asked to write
        autoFocus
        aria-label={t('My money rules')}
        value={draft}
        maxLength={AI_MAX_RULES}
        rows={8}
        placeholder={t(
          'For example:\nRent and debt come first.\nNever take money from Emergency.\nI get paid at the end of the month.',
        )}
        onChange={event => setDraft(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            onSubmit(event);
          }
        }}
        className={css({
          boxSizing: 'border-box',
          width: '100%',
          padding: '10px 12px',
          borderRadius: 10,
          border: `1px solid ${gw.line}`,
          background: gw.surfaceRaised,
          color: gw.text,
          font: 'inherit',
          fontSize: 14,
          lineHeight: 1.45,
          resize: 'vertical',
          colorScheme: 'dark',
          '&:focus': { outline: 'none', borderColor: gw.gold },
          '&::placeholder': { color: gw.muted },
        })}
      />
      <FormButtons onCancel={onDone} />
    </form>
  );
}

export function AiChanges({
  problemText,
  ...popUp
}: PopUp & { problemText: (problem: AiProblem) => string }) {
  return (
    <GwPopover
      {...popUp}
      placement="bottom end"
      width={400}
      style={{ padding: 16 }}
    >
      {popUp.isOpen && <ChangeList problemText={problemText} />}
    </GwPopover>
  );
}

function ChangeList({
  problemText,
}: {
  problemText: (problem: AiProblem) => string;
}) {
  const { t } = useTranslation();
  const [changes, setChanges] = useState<AiChangeInfo[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [undoing, setUndoing] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let isCurrent = true;
    void send('guapwise/ai-changes').then(answer => {
      if (!isCurrent) return;
      if ('changes' in answer) setChanges(answer.changes);
      else setMessage(problemText(answer.problem));
    });
    return () => {
      isCurrent = false;
    };
    // oxlint-disable-next-line react/exhaustive-deps -- `problemText` only words the answer
  }, [reload]);

  const undo = async (id: string) => {
    // The button goes away, so Escape would have nothing to close
    listRef.current?.focus();
    setUndoing(id);
    const answer = await send('guapwise/ai-undo-change', { id });
    setUndoing(null);
    setMessage(
      'kept' in answer
        ? answer.kept > 0
          ? t('Undone, except for what you edited since. That stays as it is.')
          : null
        : problemText(answer.problem),
    );
    setReload(count => count + 1);
  };

  return (
    <div
      ref={listRef}
      tabIndex={-1}
      style={{ ...columnStyle, outline: 'none' }}
    >
      <h3 style={titleStyle}>
        <Trans>Changes made by AI</Trans>
      </h3>
      {message && (
        <p role="alert" style={{ ...hintStyle, color: gw.text }}>
          {message}
        </p>
      )}
      {changes?.length === 0 && (
        <p style={hintStyle}>
          <Trans>Your AI hasn't changed anything yet.</Trans>
        </p>
      )}
      {changes && changes.length > 0 && (
        <ul
          className={scrollAreaClass}
          style={{
            margin: 0,
            padding: 0,
            listStyle: 'none',
            maxHeight: 340,
            overflowY: 'auto',
          }}
        >
          {changes.map(change => (
            <ChangeItem
              key={change.id}
              change={change}
              isDisabled={undoing !== null}
              onUndo={() => void undo(change.id)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function ChangeItem({
  change: { summary, client, createdAt, undoneAt },
  isDisabled,
  onUndo,
}: {
  change: AiChangeInfo;
  isDisabled: boolean;
  onUndo: () => void;
}) {
  const { t, i18n } = useTranslation();
  const isUndone = undoneAt != null;
  return (
    <li
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '10px 4px 10px 0',
        borderTop: `1px solid ${gw.line}`,
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 14,
            lineHeight: 1.4,
            overflowWrap: 'anywhere',
            color: isUndone ? gw.muted : gw.text,
            textDecoration: isUndone ? 'line-through' : undefined,
          }}
        >
          {summary}
        </div>
        <div style={{ fontSize: 12, color: gw.muted, marginTop: 2 }}>
          {client}
          {' · '}
          {formatAgo(createdAt, i18n.language)}
        </div>
      </div>
      {isUndone ? (
        <span style={{ fontSize: 13, color: gw.muted }}>
          <Trans>Undone</Trans>
        </span>
      ) : (
        <button
          type="button"
          aria-label={t('Undo: {{summary}}', { summary })}
          disabled={isDisabled}
          onClick={onUndo}
          className={smallButtonClass}
        >
          <Trans>Undo</Trans>
        </button>
      )}
    </li>
  );
}
