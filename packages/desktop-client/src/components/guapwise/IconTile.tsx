import type { ComponentProps, ReactNode, Ref } from 'react';

import { css, cx } from '@emotion/css';

import { PhoneIcon } from './phone/icons';
import type { PhoneIconName } from './phone/icons';
import { gw } from './tokens';

/** The height of every control in the top row of a laptop screen. */
export const TILE_SIZE = 36;

/** A soft square, the laptop's twin of the phone's icon buttons. */
export const iconTileClass = css({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  boxSizing: 'border-box',
  minWidth: TILE_SIZE,
  height: TILE_SIZE,
  flexShrink: 0,
  margin: 0,
  padding: 0,
  border: 0,
  borderRadius: 11,
  background: gw.surface,
  color: gw.text,
  font: 'inherit',
  fontSize: 14,
  fontWeight: 600,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  transition: 'background 120ms, color 120ms',
  '&:hover:not(:disabled)': { background: gw.tile },
  '&:disabled': { color: gw.disabled, cursor: 'default' },
});

type IconTileProps = Omit<ComponentProps<'button'>, 'aria-label' | 'title'> & {
  /** One of GuapWise's line icons, or pass your own as a child. */
  icon?: PhoneIconName;
  /** What a screen reader says, and the tooltip. */
  label: string;
  /** A longer tooltip, for example with the keyboard shortcut. */
  tip?: string;
  /** The mark the guides point at. */
  guide?: string;
  children?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
};

export function IconTile({
  icon,
  label,
  tip,
  guide,
  className,
  children,
  ...props
}: IconTileProps) {
  return (
    <button
      type="button"
      {...props}
      aria-label={label}
      title={tip ?? label}
      data-guide={guide}
      className={cx(iconTileClass, className)}
    >
      {icon && <PhoneIcon name={icon} size={17} />}
      {children}
    </button>
  );
}
