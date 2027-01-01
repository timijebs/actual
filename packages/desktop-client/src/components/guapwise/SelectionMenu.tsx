import { useEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { Menu } from '@actual-app/components/menu';
import type { MenuItem, MenuItemObject } from '@actual-app/components/menu';
import { css, cx } from '@emotion/css';

import { PhoneIcon } from './phone/icons';
import type { PhoneIconName } from './phone/icons';
import { gw } from './tokens';

/** What can be changed in a payment: a tile each. */
const FIELDS: Record<string, PhoneIconName> = {
  payee: 'shop',
  category: 'tag',
  notes: 'note',
  amount: 'cash',
  date: 'calendar',
  account: 'card',
  cleared: 'check',
};

/** Everything else: a line each, in this order. Left out here: at the end. */
const ACTIONS: Record<string, PhoneIconName> = {
  'bill-paid': 'check',
  'pay-in-n': 'clock',
  refund: 'income',
  'split-owed': 'split',
  'set-transfer': 'swap',
  'merge-transactions': 'collapse',
  'make-as-split-transaction': 'split',
  'unsplit-transactions': 'split',
  'view-schedule': 'repeat',
  'post-transaction': 'calendar',
  'post-transaction-today': 'plus',
  skip: 'right',
  complete: 'close',
  'link-schedule': 'repeat',
  'unlink-schedule': 'close',
  'create-rule': 'bolt',
  'run-rules': 'bolt',
  duplicate: 'addBox',
  show: 'filter',
  delete: 'erase',
};

const buttonClass = css({
  display: 'flex',
  alignItems: 'center',
  border: 0,
  borderRadius: 10,
  background: 'transparent',
  color: gw.text,
  font: 'inherit',
  fontSize: 14,
  textAlign: 'left',
  cursor: 'pointer',
  '&:hover, &:focus-visible': { background: gw.tileHover, outline: 'none' },
});

const tileClass = css({
  flexDirection: 'column',
  justifyContent: 'center',
  gap: 5,
  minWidth: 0,
  padding: '10px 2px 8px',
  background: gw.tile,
  fontSize: 12.5,
  fontWeight: 600,
});

const rowClass = css({ gap: 11, width: '100%', padding: '8px 10px' });

/** A line in a small menu: an icon and what it does. */
export const menuRowClass = cx(buttonClass, rowClass);

function isChoice<Name>(item: MenuItem<Name>): item is MenuItemObject<Name> {
  return item !== Menu.line && item.type !== Menu.label;
}

/**
 * What can be done with the payments that are ticked: the details to change
 * as tiles on top, then only the actions that fit these payments.
 */
export function SelectionMenu<Name extends string>({
  items,
  onPick,
}: {
  items: Array<MenuItem<Name>>;
  onPick: (name: Name) => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const order = Object.keys(ACTIONS);

  const choices = items.filter(isChoice).filter(item => !item.disabled);
  const place = (name: string) => {
    const index = order.indexOf(name);
    return index === -1 ? order.length : index;
  };
  const tiles = Object.keys(FIELDS).flatMap(field =>
    choices.filter(item => item.name === field),
  );
  const rows = choices
    .filter(item => !(item.name in FIELDS))
    .sort((a, b) => place(a.name) - place(b.name));

  // The letters that do the same keep working while this is open
  useEffect(() => ref.current?.focus(), []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[
      event.key
    ];
    if (!step) return;
    event.preventDefault();
    const buttons = [...event.currentTarget.querySelectorAll('button')];
    const now = buttons.findIndex(button => button === document.activeElement);
    const next = now === -1 ? 0 : now + step;
    buttons[Math.min(Math.max(next, 0), buttons.length - 1)]?.focus();
  }

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-label={t('What to do with them')}
      onKeyDown={onKeyDown}
      style={{ outline: 'none', fontFamily: gw.font }}
    >
      {tiles.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: 6,
            paddingBottom: 8,
            marginBottom: 6,
            borderBottom: `1px solid ${gw.line}`,
          }}
        >
          {tiles.map(item => (
            <button
              key={item.name}
              type="button"
              title={item.key && t('Key: {{key}}', { key: item.key })}
              className={cx(buttonClass, tileClass)}
              onClick={() => onPick(item.name)}
            >
              <span style={{ color: gw.lilac, display: 'flex' }}>
                <PhoneIcon name={FIELDS[item.name]} size={19} />
              </span>
              {item.text}
            </button>
          ))}
        </div>
      )}
      {rows.map(item => {
        const isDelete = item.name === 'delete';
        return (
          <button
            key={item.name}
            type="button"
            className={menuRowClass}
            style={isDelete ? { color: gw.red } : undefined}
            onClick={() => onPick(item.name)}
          >
            <span
              style={{ color: isDelete ? gw.red : gw.muted, display: 'flex' }}
            >
              <PhoneIcon name={ACTIONS[item.name] ?? 'dots'} size={18} />
            </span>
            <span style={{ flex: 1 }}>{item.text}</span>
            {item.key && (
              <span
                aria-hidden="true"
                style={{ color: gw.muted, fontSize: 12, fontWeight: 600 }}
              >
                {item.key}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
