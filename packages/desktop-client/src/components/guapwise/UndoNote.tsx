import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listen } from '@actual-app/core/platform/client/connection';
import type { UndoNote as Note } from '@actual-app/core/server/guapwise-undo-note';
import * as monthUtils from '@actual-app/core/shared/months';

import { FinancialText } from '#components/FinancialText';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';

import { splitEmoji } from './planUtils';
import { gw } from './tokens';

const SHOWN_MS = 2600;
const FADE_MS = 350;

/**
 * A small, quiet line at the bottom that says what Undo or Redo just did.
 * An undo can change something further down or on another screen, so without
 * it you cannot tell what moved. It never takes clicks and leaves by itself.
 */
export function UndoNote() {
  const { t } = useTranslation();
  const format = useFormat();
  const [shown, setShown] = useState<{ note: Note; isRedo: boolean } | null>(
    null,
  );
  const [isFading, setIsFading] = useState(false);

  useEffect(
    () =>
      listen('undo-event', ({ note, isRedo }) => {
        if (!note) return;
        setIsFading(false);
        setShown({ note, isRedo: isRedo === true });
      }),
    [],
  );

  useEffect(() => {
    if (!shown) return;
    const fade = setTimeout(() => setIsFading(true), SHOWN_MS);
    const hide = setTimeout(() => setShown(null), SHOWN_MS + FADE_MS);
    return () => {
      clearTimeout(fade);
      clearTimeout(hide);
    };
  }, [shown]);

  function describe(note: Note): { what: string; amount?: number } {
    switch (note.kind) {
      case 'assigned':
        return {
          what: t('{{category}} in {{month}}', {
            category: splitEmoji(note.category).label,
            month: monthUtils.format(note.month, 'MMM'),
          }),
          amount: note.amount,
        };
      case 'assigned-many':
        return {
          what: t('assigned amounts ({{number}})', { number: note.number }),
        };
      case 'transaction':
        return {
          what: note.payee ?? t('a transaction'),
          amount: note.amount,
        };
      case 'transactions':
        return {
          what: t('transactions ({{number}})', { number: note.number }),
        };
      case 'schedule':
        return { what: t('a scheduled transaction') };
      case 'category':
        return { what: t('a category') };
      case 'group':
        return { what: t('a category group') };
      case 'account':
        return { what: t('an account') };
      case 'note':
        return { what: t('a note') };
      case 'payee':
        return { what: t('a payee') };
      case 'rule':
        return { what: t('a rule') };
      default:
        return { what: t('a target or setting') };
    }
  }

  const text = shown && describe(shown.note);

  return (
    <div
      role="status"
      style={{
        position: 'fixed',
        left: 0,
        right: 0,
        // Above the phone's tab bar as well
        bottom: 'calc(env(safe-area-inset-bottom) + 84px)',
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
        zIndex: 3001,
      }}
    >
      {shown && text && (
        <span
          style={{
            maxWidth: '80vw',
            padding: '5px 12px',
            borderRadius: 999,
            background: gw.surfaceRaised,
            border: `1px solid ${gw.line}`,
            color: gw.muted,
            fontSize: 12,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            opacity: isFading ? 0 : 0.92,
            transition: `opacity ${FADE_MS}ms ease`,
          }}
        >
          {shown.isRedo
            ? t('Redone: {{what}}', { what: text.what })
            : t('Undone: {{what}}', { what: text.what })}
          {text.amount != null && (
            <>
              {' · '}
              <PrivacyFilter style={{ display: 'inline-flex' }}>
                <FinancialText>
                  {format(text.amount, 'financial')}
                </FinancialText>
              </PrivacyFilter>
            </>
          )}
        </span>
      )}
    </div>
  );
}
