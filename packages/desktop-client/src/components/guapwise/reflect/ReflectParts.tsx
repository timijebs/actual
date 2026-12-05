import { useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { Popover } from '@actual-app/components/popover';
import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';

import { CheckIcon, ChevronDownIcon } from '#components/guapwise/PlanTable';
import { gw } from '#components/guapwise/tokens';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { usePrivacyMode } from '#hooks/usePrivacyMode';

/** "Nov 26": short month label for chart axes. */
export function shortMonth(month: string) {
  return monthUtils.format(month, 'MMM yy');
}

/** "November 2026": long month label for tooltips. */
export function longMonth(month: string) {
  return monthUtils.format(month, 'MMMM yyyy');
}

/** Formats money, hidden behind the privacy blur when privacy mode is on. */
export function Money({
  value,
  noDecimals,
}: {
  value: number;
  noDecimals?: boolean;
}) {
  const format = useFormat();
  return (
    <PrivacyFilter>
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>
        {format(value, noDecimals ? 'financial-no-decimals' : 'financial')}
      </span>
    </PrivacyFilter>
  );
}

/** Axis labels: whole amounts, or dots in privacy mode. */
export function useAxisMoney() {
  const format = useFormat();
  const isPrivate = usePrivacyMode();
  return (value: number) =>
    isPrivate ? '•••' : format(value, 'financial-no-decimals');
}

export const axisTick = { fill: gw.muted, fontSize: 12 };

/** A rounded panel. Panels stack in a column, or sit side by side in a Row. */
export function Card({
  children,
  padding = 24,
  grow,
}: {
  children: ReactNode;
  padding?: number;
  /** Width share inside a Row, e.g. 2 for twice as wide as a 1. */
  grow?: number;
}) {
  return (
    <section
      style={{
        boxSizing: 'border-box',
        flex: grow ? `${grow} 1 300px` : undefined,
        minWidth: 0,
        padding,
        borderRadius: 18,
        background: gw.surface,
        border: `1px solid ${gw.line}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
      }}
    >
      {children}
    </section>
  );
}

/** Cards side by side, wrapping on narrow screens. */
export function Row({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        display: 'flex',
        gap: 20,
        flexWrap: 'wrap',
        alignItems: 'stretch',
      }}
    >
      {children}
    </div>
  );
}

export function Stat({
  label,
  value,
  tone = 'plain',
  size = 'normal',
  note,
}: {
  label: ReactNode;
  value: ReactNode;
  tone?: 'plain' | 'good' | 'bad' | 'gold';
  size?: 'normal' | 'big' | 'small';
  note?: ReactNode;
}) {
  const color =
    tone === 'good'
      ? gw.green
      : tone === 'bad'
        ? gw.red
        : tone === 'gold'
          ? gw.gold
          : gw.text;
  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}
    >
      <span style={{ fontSize: 13, color: gw.muted }}>{label}</span>
      <span
        style={{
          fontSize: size === 'big' ? 30 : size === 'small' ? 16 : 20,
          fontWeight: 700,
          letterSpacing: '-0.01em',
          color,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {value}
      </span>
      {note && <span style={{ fontSize: 12, color: gw.muted }}>{note}</span>}
    </div>
  );
}

/** Stats laid out in a grid of equal columns. */
export function StatGrid({
  columns = 2,
  children,
}: {
  columns?: number;
  children: ReactNode;
}) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(auto-fit, minmax(${columns > 2 ? 160 : 220}px, 1fr))`,
        gap: '22px 28px',
      }}
    >
      {children}
    </div>
  );
}

/** Two or more options in one pill, like "Categories | Groups". */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<[T, string]>;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      style={{
        display: 'flex',
        padding: 3,
        borderRadius: 10,
        background: gw.page,
        border: `1px solid ${gw.line}`,
      }}
    >
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={option === value}
          onClick={() => onChange(option)}
          className={css({
            minHeight: 30,
            padding: '4px 18px',
            borderRadius: 8,
            border: 0,
            background: option === value ? gw.tile : 'transparent',
            color: option === value ? gw.text : gw.muted,
            font: 'inherit',
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
            '&:hover': { color: gw.text },
          })}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** A small coloured square or line, for chart legends. */
export function LegendChips({
  items,
}: {
  items: Array<{ label: string; color: string; kind?: 'box' | 'line' }>;
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '8px 18px',
        color: gw.muted,
        fontSize: 13,
      }}
    >
      {items.map(item => (
        <span
          key={item.label}
          style={{ display: 'flex', alignItems: 'center', gap: 8 }}
        >
          <span
            style={
              item.kind === 'line'
                ? {
                    width: 18,
                    height: 3,
                    borderRadius: 2,
                    background: item.color,
                  }
                : {
                    width: 12,
                    height: 12,
                    borderRadius: 3,
                    background: item.color,
                  }
            }
          />
          {item.label}
        </span>
      ))}
    </div>
  );
}

/** The box that shows up when hovering a bar, slice or point. */
export function TooltipBox({
  title,
  rows,
}: {
  title: ReactNode;
  rows: Array<{ label: ReactNode; value: number; color?: string }>;
}) {
  return (
    <div
      style={{
        padding: '10px 12px',
        borderRadius: 12,
        background: gw.surfaceRaised,
        border: `1px solid ${gw.line}`,
        color: gw.text,
        fontSize: 13,
        minWidth: 180,
        boxShadow: gw.shadow,
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: 6 }}>{title}</div>
      {rows.map((row, index) => (
        <div
          key={index}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '2px 0',
          }}
        >
          {row.color && (
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                background: row.color,
              }}
            />
          )}
          <span style={{ flex: 1, color: gw.muted }}>{row.label}</span>
          <span style={{ fontWeight: 600 }}>
            <Money value={row.value} />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Shown in place of a chart while data loads or when there is none. */
export function ChartMessage({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        height: 340,
        display: 'grid',
        placeItems: 'center',
        color: gw.muted,
        fontSize: 14,
        textAlign: 'center',
      }}
    >
      {children}
    </div>
  );
}

/** A pill button that opens a popover underneath it. */
export function FilterButton({
  label,
  isActive,
  width = 280,
  children,
}: {
  label: ReactNode;
  isActive?: boolean;
  width?: number;
  children: (close: () => void) => ReactNode;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(true)}
        className={css({
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          minHeight: 36,
          padding: '6px 14px',
          borderRadius: 999,
          border: `1px solid ${isActive ? gw.gold : gw.line}`,
          background: isActive ? gw.goldSoft : gw.surfaceRaised,
          color: isActive ? gw.gold : gw.text,
          font: 'inherit',
          fontSize: 13,
          fontWeight: 600,
          cursor: 'pointer',
          '&:hover': { borderColor: gw.gold },
        })}
      >
        {label}
        <ChevronDownIcon />
      </button>
      <Popover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="bottom start"
        style={{
          padding: 8,
          width,
          maxHeight: 420,
          overflow: 'auto',
          background: gw.surface,
          border: `1px solid ${gw.line}`,
          borderRadius: 14,
        }}
      >
        {children(() => setIsOpen(false))}
      </Popover>
    </>
  );
}

/** A row inside a filter popover: either a choice or a checkbox. */
export function MenuRow({
  label,
  isChecked,
  isIndeterminate,
  kind = 'check',
  indent = 0,
  isBold,
  onPress,
}: {
  label: ReactNode;
  isChecked: boolean;
  isIndeterminate?: boolean;
  kind?: 'check' | 'radio';
  indent?: number;
  isBold?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      role={kind === 'radio' ? 'menuitemradio' : 'menuitemcheckbox'}
      aria-checked={isIndeterminate ? 'mixed' : isChecked}
      onClick={onPress}
      className={css({
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        width: '100%',
        padding: '8px 10px',
        paddingLeft: 10 + indent,
        border: 0,
        borderRadius: 8,
        background: 'transparent',
        color: gw.text,
        font: 'inherit',
        fontSize: 14,
        fontWeight: isBold ? 700 : 400,
        textAlign: 'left',
        cursor: 'pointer',
        '&:hover': { background: gw.tile },
      })}
    >
      <span
        aria-hidden="true"
        style={{
          width: 16,
          height: 16,
          flexShrink: 0,
          borderRadius: kind === 'radio' ? 999 : 4,
          border: `1.5px solid ${isChecked || isIndeterminate ? gw.gold : gw.muted}`,
          background: isChecked ? gw.gold : 'transparent',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        {isChecked && (
          <span
            style={{
              display: 'grid',
              color: gw.onGold,
              transform: 'scale(0.75)',
            }}
          >
            <CheckIcon />
          </span>
        )}
        {isIndeterminate && !isChecked && (
          <span
            style={{
              width: 8,
              height: 2,
              borderRadius: 2,
              background: gw.gold,
            }}
          />
        )}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>{label}</span>
    </button>
  );
}
