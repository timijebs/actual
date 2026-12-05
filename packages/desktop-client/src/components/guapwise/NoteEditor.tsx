import { useState } from 'react';
import type { FormEvent, RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import { css } from '@emotion/css';

import { useNotes } from '#hooks/useNotes';

import { GwPopover } from './GwPopover';
import { EditorButton } from './TargetEditor';
import { gw } from './tokens';

type NoteEditorProps = {
  /** The element the editor opens from. */
  triggerRef: RefObject<HTMLElement | null>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** The note's id in Actual's notes table. */
  id: string;
  title: string;
  placeholder?: string;
};

/**
 * Edits a note in a small GuapWise pop-up beside what was clicked, in place
 * of Actual's full-screen notes window.
 */
export function NoteEditor({
  triggerRef,
  isOpen,
  onOpenChange,
  id,
  title,
  placeholder,
}: NoteEditorProps) {
  return (
    <GwPopover
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement="bottom start"
      width={340}
      style={{ padding: 16 }}
    >
      {/* Mounted only while open, so it starts from the saved note. */}
      {isOpen && (
        <NoteForm
          id={id}
          title={title}
          placeholder={placeholder}
          onDone={() => onOpenChange(false)}
        />
      )}
    </GwPopover>
  );
}

function NoteForm({
  id,
  title,
  placeholder,
  onDone,
}: {
  id: string;
  title: string;
  placeholder?: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  // The saved note loads a moment after the editor opens, so show it
  // until the user starts typing (notes brought over from YNAB included).
  const saved = useNotes(id) ?? '';
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? saved;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send('notes-save', { id, note: text });
    onDone();
  };

  return (
    <form
      onSubmit={onSubmit}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{title}</h3>
      <textarea
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just asked to write
        autoFocus
        aria-label={title}
        value={text}
        placeholder={placeholder ?? t('Write a note…')}
        onChange={event => setDraft(event.target.value)}
        onKeyDown={event => {
          // Ctrl/Cmd + Enter saves, like most note boxes.
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            onSubmit(event);
          }
        }}
        rows={5}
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
      <div style={{ display: 'flex', gap: 8 }}>
        <EditorButton onPress={onDone}>
          <Trans>Cancel</Trans>
        </EditorButton>
        <EditorButton isPrimary type="submit">
          <Trans>Save</Trans>
        </EditorButton>
      </div>
    </form>
  );
}
