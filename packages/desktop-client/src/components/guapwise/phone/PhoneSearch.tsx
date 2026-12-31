import { useTranslation } from 'react-i18next';

import { gw } from '#components/guapwise/tokens';

import { PhoneIcon } from './icons';
import { PAGE_SIDE, pressable } from './ui';

/** The search field of a phone list or a picker. */
export function PhoneSearch({
  value,
  onChange,
  placeholder,
  isFocused = false,
  isOnPage = false,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** Starts with the keyboard open. */
  isFocused?: boolean;
  /** Straight on a page, so it brings its own room around it. */
  isOnPage?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div
      style={{
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        height: 48,
        margin: isOnPage ? `4px ${PAGE_SIDE}px 12px` : 0,
        padding: '0 4px 0 14px',
        borderRadius: 16,
        background: gw.surface,
        color: gw.muted,
      }}
    >
      <PhoneIcon name="search" size={19} />
      <input
        type="text"
        autoComplete="off"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just asked to type a name
        autoFocus={isFocused}
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={event => onChange(event.target.value)}
        style={{
          flex: 1,
          minWidth: 0,
          height: '100%',
          border: 0,
          outline: 'none',
          background: 'transparent',
          color: gw.text,
          font: 'inherit',
          // Smaller text makes an iPhone zoom in on the field
          fontSize: 16,
        }}
      />
      {value !== '' && (
        <button
          type="button"
          aria-label={t('Clear search')}
          onClick={() => onChange('')}
          className={pressable}
          style={{
            width: 40,
            height: 40,
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <PhoneIcon name="close" size={17} />
        </button>
      )}
    </div>
  );
}
