import type { ReactNode } from 'react';

import { gw } from './tokens';

// The text Pay in N writes on a plan's transactions, e.g. "Pay in 3 · Zalando
// · 1/3", "Pay in 4 · Fnac · 2-3/4" or "Pay in 3 · Zalando · paid off".
const PLAN_NOTE =
  /Pay in \d+ · [^·]+?(?: · (?:\d+(?:-\d+)?\/\d+|paid off))?(?= · |$)/;

/** The part of a note that says the transaction belongs to a Pay in N plan. */
export function splitPayInNNote(notes: string) {
  const match = PLAN_NOTE.exec(notes);
  if (!match) {
    return null;
  }
  const before = notes.slice(0, match.index).replace(/\s*·\s*$/, '');
  const after = notes
    .slice(match.index + match[0].length)
    .replace(/^\s*·\s*/, '');
  return { before, plan: match[0].trim(), after };
}

type PayInNNoteProps = {
  notes: string;
  /** How the rest of the note (outside the plan part) is shown. */
  renderRest: (text: string) => ReactNode;
};

/**
 * Shows a note with its Pay in N part as a gold badge, so a plan's
 * transactions stand out on every transaction screen.
 */
export function PayInNNote({ notes, renderRest }: PayInNNoteProps) {
  const parts = splitPayInNNote(notes);
  if (!parts) {
    return renderRest(notes);
  }
  return (
    <>
      {parts.before && <>{renderRest(parts.before)} </>}
      <span
        title={parts.plan}
        style={{
          display: 'inline-block',
          padding: '1px 8px',
          marginRight: 4,
          borderRadius: 999,
          background: gw.goldSoft,
          color: gw.gold,
          border: `1px solid ${gw.gold}`,
          fontSize: 12,
          fontWeight: 600,
          lineHeight: '18px',
          whiteSpace: 'nowrap',
          verticalAlign: 'middle',
        }}
      >
        {parts.plan}
      </span>
      {parts.after && renderRest(parts.after)}
    </>
  );
}
