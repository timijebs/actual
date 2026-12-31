import type { ReactNode } from 'react';

import { gw } from '#components/guapwise/tokens';
import { MobileSheet } from '#components/mobile/MobileSheet';
import type { Modal } from '#modals/modalsSlice';

/**
 * A sheet that slides up over a phone screen, in the page's own colour so
 * the cards in it look the same as everywhere else.
 */
export function PhoneSheet({
  name,
  title,
  isTitleHidden = false,
  isTall = false,
  onClose,
  children,
}: {
  name: Modal['name'];
  /** Always read out; `isTitleHidden` when the sheet shows its own. */
  title: string;
  isTitleHidden?: boolean;
  /** Always nearly the whole screen, for sheets with a lot in them. */
  isTall?: boolean;
  onClose?: () => void;
  children: (args: { close: () => void }) => ReactNode;
}) {
  const height = 'calc(var(--visual-viewport-height) * 0.92)';
  return (
    <MobileSheet
      name={name}
      title={title}
      isTitleHidden={isTitleHidden}
      onClose={onClose}
      sheetStyle={{
        backgroundColor: gw.page,
        maxHeight: height,
        ...(isTall && { height }),
      }}
    >
      {({ close }) => (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            minHeight: '100%',
            boxSizing: 'border-box',
            padding: '4px 16px 16px',
            color: gw.text,
            fontFamily: gw.font,
          }}
        >
          {children({ close })}
        </div>
      )}
    </MobileSheet>
  );
}
