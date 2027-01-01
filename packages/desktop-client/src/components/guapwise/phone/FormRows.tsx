import type { ReactNode } from 'react';

import * as monthUtils from '@actual-app/core/shared/months';

import { gw } from '#components/guapwise/tokens';
import { useLocale } from '#hooks/useLocale';

import { PhoneIcon } from './icons';
import type { PhoneIconName } from './icons';
import { phoneRowClass, pressable, RowText } from './ui';

/** The lines of a phone form: a small icon, a name, and what is chosen. */

const lineStyle = {
  position: 'relative',
  minHeight: 52,
  padding: '4px 0',
} as const;

function Start({
  icon,
  emoji,
  label,
}: {
  icon: PhoneIconName;
  emoji?: string | null;
  label: string;
}) {
  return (
    <>
      <span
        aria-hidden="true"
        style={{ width: 20, textAlign: 'center', color: gw.muted }}
      >
        {emoji ?? <PhoneIcon name={icon} size={19} />}
      </span>
      <span style={{ color: gw.muted, fontSize: 15, flexShrink: 0 }}>
        {label}
      </span>
    </>
  );
}

function End({ value, placeholder }: { value?: string; placeholder?: string }) {
  return (
    <>
      <span
        style={{
          flex: 1,
          minWidth: 0,
          textAlign: 'right',
          fontSize: 16,
          fontWeight: value ? 600 : 400,
          color: value ? gw.text : gw.muted,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {value || placeholder}
      </span>
      <span style={{ color: gw.muted }}>
        <PhoneIcon name="right" size={16} />
      </span>
    </>
  );
}

/** Opens a list to pick from. */
export function FieldRow({
  icon,
  emoji,
  label,
  value,
  placeholder,
  onPress,
}: {
  icon: PhoneIconName;
  emoji?: string | null;
  label: string;
  value?: string;
  placeholder?: string;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={`${pressable} ${phoneRowClass}`}
      style={lineStyle}
    >
      <Start icon={icon} emoji={emoji} label={label} />{' '}
      <End value={value} placeholder={placeholder} />
    </button>
  );
}

/** Lies over the line, so the phone's own list or calendar opens from it. */
const overlayStyle = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  opacity: 0,
  fontSize: 16,
  colorScheme: 'dark',
} as const;

export function SelectRow<T extends string>({
  icon,
  label,
  options,
  value,
  onChange,
}: {
  icon: PhoneIconName;
  label: string;
  options: ReadonlyArray<readonly [T, string]>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className={phoneRowClass} style={lineStyle}>
      <Start icon={icon} label={label} />
      <End value={options.find(([option]) => option === value)?.[1]} />
      <select
        aria-label={label}
        value={value}
        onChange={event => {
          const picked = options.find(
            ([option]) => option === event.target.value,
          );
          if (picked) {
            onChange(picked[0]);
          }
        }}
        style={overlayStyle}
      >
        {options.map(([option, name]) => (
          <option key={option} value={option}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}

export function DateRow({
  label,
  date,
  onChange,
}: {
  label: string;
  date: string;
  onChange: (date: string) => void;
}) {
  const locale = useLocale();
  const isThisYear =
    monthUtils.getYear(date) === monthUtils.getYear(monthUtils.currentDay());
  return (
    <div className={phoneRowClass} style={lineStyle}>
      <Start icon="calendar" label={label} />
      <End
        value={monthUtils.format(
          date,
          isThisYear ? 'EEE d MMM' : 'd MMM yyyy',
          locale,
        )}
      />
      <input
        type="date"
        aria-label={label}
        value={date}
        onChange={event => {
          if (event.target.value) {
            onChange(event.target.value);
          }
        }}
        onClick={event => {
          try {
            event.currentTarget.showPicker();
          } catch {
            // Older browsers open it by themselves
          }
        }}
        style={overlayStyle}
      />
    </div>
  );
}

export function TextRow({
  icon,
  label,
  value,
  placeholder,
  inputMode,
  onChange,
}: {
  icon: PhoneIconName;
  label: string;
  value: string;
  placeholder?: string;
  inputMode?: 'text' | 'decimal';
  onChange: (value: string) => void;
}) {
  return (
    <label className={phoneRowClass} style={lineStyle}>
      <Start icon={icon} label={label} />
      <input
        type="text"
        inputMode={inputMode}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onChange={event => onChange(event.target.value)}
        style={{
          flex: 1,
          minWidth: 0,
          height: 44,
          border: 0,
          outline: 'none',
          background: 'transparent',
          color: gw.text,
          font: 'inherit',
          // Smaller text makes an iPhone zoom in on the field
          fontSize: 16,
          fontWeight: 600,
          textAlign: 'right',
        }}
      />
    </label>
  );
}

export function SwitchRow({
  title,
  note,
  isOn,
  onChange,
}: {
  title: string;
  note?: ReactNode;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      aria-label={title}
      onClick={() => onChange(!isOn)}
      className={`${pressable} ${phoneRowClass}`}
    >
      <RowText
        title={title}
        note={note && <span style={{ whiteSpace: 'normal' }}>{note}</span>}
      />
      <Switch isOn={isOn} />
    </button>
  );
}

export function Switch({ isOn }: { isOn: boolean }) {
  return (
    <span
      aria-hidden="true"
      style={{
        position: 'relative',
        width: 48,
        height: 28,
        flexShrink: 0,
        borderRadius: 999,
        background: isOn ? gw.gold : gw.tile,
        transition: 'background 150ms',
      }}
    >
      <span
        style={{
          position: 'absolute',
          top: 4,
          left: isOn ? 24 : 4,
          width: 20,
          height: 20,
          borderRadius: 999,
          background: isOn ? gw.onGold : gw.white,
          transition: 'left 150ms',
        }}
      />
    </span>
  );
}
