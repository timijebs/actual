import type { ComponentProps, CSSProperties, ReactNode, Ref } from 'react';

import { css, cx } from '@emotion/css';

import { FinancialText } from '#components/FinancialText';
import type { CategoryStatus } from '#components/guapwise/planUtils';
import { gw } from '#components/guapwise/tokens';
import { usePrivacyMode } from '#hooks/usePrivacyMode';

import { PhoneIcon } from './icons';
import type { PhoneIconName } from './icons';

/** Shared parts of the phone screens: one look, one place to change it. */

/** The room a page leaves at its sides. */
export const PAGE_SIDE = 16;

/** Every phone button starts from this: no browser look, a soft press. */
export const pressable = css({
  border: 0,
  margin: 0,
  padding: 0,
  background: 'transparent',
  color: 'inherit',
  font: 'inherit',
  textAlign: 'left',
  textDecoration: 'none',
  cursor: 'pointer',
  WebkitTapHighlightColor: 'transparent',
  touchAction: 'manipulation',
  transition: 'opacity 120ms',
  '&:active': { opacity: 0.6 },
  '&:disabled': { opacity: 0.45, cursor: 'default' },
});

const ringColours: Record<CategoryStatus, string> = {
  funded: gw.green,
  underfunded: gw.gold,
  overspent: gw.red,
  empty: gw.tile,
};

/** A category's emoji in a ring that fills up as its money does. */
export function CategoryRing({
  emoji,
  label,
  status,
  progress,
  size = 46,
}: {
  emoji: string | null;
  /** Its first letter stands in when the category has no emoji. */
  label: string;
  status: CategoryStatus;
  /** 0 to 100. */
  progress: number;
  size?: number;
}) {
  const stroke = size > 60 ? 4 : 3;
  const radius = (size - stroke - 1) / 2;
  const around = 2 * Math.PI * radius;
  const filled = Math.max(0, Math.min(100, progress)) / 100;
  const centre = size / 2;
  return (
    <span
      aria-hidden="true"
      style={{
        position: 'relative',
        width: size,
        height: size,
        flexShrink: 0,
        display: 'block',
      }}
    >
      <svg width={size} height={size} style={{ display: 'block' }}>
        <circle
          cx={centre}
          cy={centre}
          r={radius}
          fill={gw.surfaceRaised}
          stroke={gw.tile}
          strokeWidth={stroke}
        />
        {filled > 0 && (
          <circle
            cx={centre}
            cy={centre}
            r={radius}
            fill="none"
            stroke={ringColours[status]}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${around * filled} ${around}`}
            transform={`rotate(-90 ${centre} ${centre})`}
            style={{ transition: 'stroke-dasharray 300ms ease' }}
          />
        )}
      </svg>
      <span
        style={{
          position: 'absolute',
          inset: 0,
          display: 'grid',
          placeItems: 'center',
          fontSize: size * 0.43,
          lineHeight: 1,
          fontWeight: 600,
          color: gw.muted,
        }}
      >
        {emoji ?? label.slice(0, 1).toUpperCase()}
      </span>
    </span>
  );
}

/** A small rounded square with an icon or an emoji, at the start of a row. */
export function RowTile({
  icon,
  emoji,
  colour = gw.gold,
  size = 42,
}: {
  icon?: PhoneIconName;
  emoji?: string | null;
  colour?: string;
  size?: number;
}) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: 14,
        background: gw.surfaceRaised,
        color: colour,
        display: 'grid',
        placeItems: 'center',
        fontSize: 20,
        lineHeight: 1,
      }}
    >
      {emoji ?? (icon && <PhoneIcon name={icon} size={20} />)}
    </span>
  );
}

type IconButtonProps = Omit<ComponentProps<'button'>, 'aria-label'> & {
  icon: PhoneIconName;
  label: string;
  isAccent?: boolean;
  ref?: Ref<HTMLButtonElement>;
};

/** A square button with just an icon; `label` is what a screen reader says. */
export function IconButton({
  icon,
  label,
  isAccent = false,
  className,
  style,
  ...props
}: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      {...props}
      className={cx(pressable, className)}
      style={{
        width: 44,
        height: 44,
        flexShrink: 0,
        borderRadius: 15,
        background: isAccent ? gw.gold : gw.surface,
        color: isAccent ? gw.onGold : gw.text,
        display: 'grid',
        placeItems: 'center',
        ...style,
      }}
    >
      <PhoneIcon name={icon} size={20} />
    </button>
  );
}

/** A group of rows on its own soft panel. */
export function PhoneCard({
  children,
  style,
  ...props
}: ComponentProps<'section'>) {
  return (
    <section
      {...props}
      style={{
        flexShrink: 0,
        background: gw.surface,
        borderRadius: 22,
        padding: '4px 14px',
        ...style,
      }}
    >
      {children}
    </section>
  );
}

/** The quiet heading above a card, with something small on its right. */
export function SectionLabel({
  children,
  end,
  style,
}: {
  children: ReactNode;
  end?: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: '0 4px',
        color: gw.muted,
        fontSize: 14,
        fontWeight: 600,
        ...style,
      }}
    >
      {children}
      {end != null && <span style={{ fontWeight: 500 }}>{end}</span>}
    </div>
  );
}

const rowClass = css({
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  width: '100%',
  minHeight: 64,
  padding: '10px 0',
  boxSizing: 'border-box',
  '&:not(:last-child)': { borderBottom: `1px solid ${gw.surfaceRaised}` },
});

export { rowClass as phoneRowClass };

/** What a row says in its middle: a name, and a short line under it. */
export function RowText({
  title,
  note,
  noteColour = gw.muted,
  isQuiet = false,
}: {
  title: ReactNode;
  note?: ReactNode;
  noteColour?: string;
  isQuiet?: boolean;
}) {
  return (
    <span style={{ flex: 1, minWidth: 0, display: 'block' }}>
      <span
        style={{
          display: 'block',
          fontSize: 16,
          fontWeight: 500,
          lineHeight: 1.3,
          color: isQuiet ? gw.muted : gw.text,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {title}
      </span>
      {note != null && note !== '' && (
        <span
          style={{
            display: 'block',
            marginTop: 2,
            fontSize: 13,
            lineHeight: 1.3,
            color: noteColour,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {note}
        </span>
      )}
    </span>
  );
}

/** An amount, hidden in privacy mode. */
export function Money({
  children,
  size = 17,
  weight = 600,
  colour = gw.text,
  style,
  ...props
}: {
  children: string;
  size?: number;
  weight?: number;
  colour?: string;
  style?: CSSProperties;
  'data-testid'?: string;
}) {
  const isHidden = usePrivacyMode();
  return (
    <FinancialText
      {...props}
      style={{
        fontSize: size,
        fontWeight: weight,
        color: colour,
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {isHidden ? children.replace(/\d/g, '•') : children}
    </FinancialText>
  );
}

/** A row that opens something: a tile, words and an arrow. */
export function LinkRow({
  icon,
  emoji,
  iconColour,
  tile,
  title,
  note,
  noteColour,
  end,
  hasArrow = true,
  ...props
}: Omit<ComponentProps<'button'>, 'title'> & {
  icon?: PhoneIconName;
  emoji?: string | null;
  iconColour?: string;
  /** Something of its own in place of the icon, such as a bank's logo. */
  tile?: ReactNode;
  title: ReactNode;
  note?: ReactNode;
  noteColour?: string;
  end?: ReactNode;
  hasArrow?: boolean;
}) {
  return (
    <button type="button" {...props} className={cx(pressable, rowClass)}>
      {tile ||
        ((icon || emoji) && (
          <RowTile icon={icon} emoji={emoji} colour={iconColour} />
        ))}
      <RowText title={title} note={note} noteColour={noteColour} />
      {end}
      {hasArrow && (
        <span style={{ color: gw.muted }}>
          <PhoneIcon name="right" size={18} />
        </span>
      )}
    </button>
  );
}

/** A choice in a row that scrolls sideways. */
export function PhoneChip({
  isOn = false,
  colour = gw.text,
  children,
  ...props
}: ComponentProps<'button'> & { isOn?: boolean; colour?: string }) {
  return (
    <button
      type="button"
      {...props}
      className={pressable}
      style={{
        height: 40,
        padding: '0 14px',
        flexShrink: 0,
        borderRadius: 13,
        whiteSpace: 'nowrap',
        fontSize: 14,
        fontWeight: 600,
        background: isOn ? gw.gold : gw.surface,
        color: isOn ? gw.onGold : colour,
        ...props.style,
      }}
    >
      {children}
    </button>
  );
}

/** Chips on one line, running off the page's edge when there are many. */
export const chipRow = css({
  display: 'flex',
  flexShrink: 0,
  gap: 8,
  overflowX: 'auto',
  margin: `0 -${PAGE_SIDE}px`,
  padding: `0 ${PAGE_SIDE}px`,
});

/** The full-width button at the end of a sheet or a card. */
export function WideButton({
  isPrimary = false,
  children,
  style,
  ...props
}: ComponentProps<'button'> & { isPrimary?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={pressable}
      style={{
        flex: 1,
        minHeight: 50,
        padding: '0 16px',
        borderRadius: 16,
        textAlign: 'center',
        fontSize: 16,
        fontWeight: 700,
        background: isPrimary ? gw.gold : gw.surfaceRaised,
        color: isPrimary ? gw.onGold : gw.text,
        ...style,
      }}
    >
      {children}
    </button>
  );
}

/** Two or three choices side by side, one of them on. */
export function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
  background = gw.surface,
}: {
  label: string;
  options: Array<[T, string]>;
  value: T;
  onChange: (value: T) => void;
  background?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      style={{
        flex: 1,
        display: 'flex',
        padding: 4,
        borderRadius: 15,
        background,
      }}
    >
      {options.map(([option, name]) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={option === value}
          onClick={() => onChange(option)}
          className={pressable}
          style={{
            flex: 1,
            height: 36,
            borderRadius: 11,
            textAlign: 'center',
            fontSize: 14,
            fontWeight: 600,
            background: option === value ? gw.tile : 'transparent',
            color: option === value ? gw.text : gw.muted,
          }}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
