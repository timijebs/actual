import type { CSSProperties } from 'react';

// The one place the logo comes from. To change it, replace logo.svg and run
// node scripts/guapwise/make-icons.mjs for the home-screen and tab icons.
import logoUrl from './logo.svg';
import { gw } from './tokens';

/** The logo on a small rounded tile, as it sits in the sidebar. */
export function GuapwiseLogoTile({ style }: { style?: CSSProperties }) {
  return (
    <div
      style={{
        width: 34,
        height: 34,
        flexShrink: 0,
        display: 'grid',
        placeItems: 'center',
        borderRadius: 10,
        background: gw.surfaceRaised,
        border: `1px solid ${gw.line}`,
        boxSizing: 'border-box',
        ...style,
      }}
    >
      <GuapwiseLogo size={24} />
    </div>
  );
}

type GuapwiseLogoProps = {
  size?: number;
  style?: CSSProperties;
  title?: string;
};

export function GuapwiseLogo({ size = 32, style, title }: GuapwiseLogoProps) {
  return (
    <img
      src={logoUrl}
      width={size}
      height={size}
      alt={title ?? ''}
      draggable={false}
      style={{ display: 'block', ...style }}
    />
  );
}
