import type { ComponentType, SVGProps } from 'react';
import { NavLink } from 'react-router';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { SvgCheveronRight } from '@actual-app/components/icons/v1';
import { theme } from '@actual-app/components/theme';
import { css } from '@emotion/css';

import { gw } from '#components/guapwise/tokens';

type SettingsNavLinkProps = {
  title: string;
  Icon:
    | ComponentType<SVGProps<SVGElement>>
    | ComponentType<SVGProps<SVGSVGElement>>;
  to: string;
};

export function SettingsNavLink({ title, Icon, to }: SettingsNavLinkProps) {
  const { isNarrowWidth } = useResponsive();

  if (isNarrowWidth) {
    return (
      <NavLink
        to={to}
        className={css({
          fontSize: 16,
          fontWeight: 500,
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          minHeight: 58,
          marginInline: 16,
          textDecoration: 'none',
          color: theme.settingsNavItemText,
          '& + &': { borderTop: `1px solid ${theme.settingsCardBorder}` },
        })}
      >
        <span style={{ display: 'flex', color: gw.gold }}>
          <Icon width={20} height={20} />
        </span>
        <span style={{ flex: 1 }}>{title}</span>
        <SvgCheveronRight
          width={20}
          height={20}
          style={{ flexShrink: 0, opacity: 0.5 }}
        />
      </NavLink>
    );
  }

  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        css({
          fontSize: 14,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          minHeight: 38,
          padding: '0 12px',
          borderRadius: 11,
          textDecoration: 'none',
          fontWeight: isActive ? 600 : 500,
          color: isActive
            ? theme.settingsNavItemTextSelected
            : theme.settingsNavItemText,
          backgroundColor: isActive
            ? theme.settingsNavItemBackgroundSelected
            : 'transparent',
          ':hover': {
            backgroundColor: isActive
              ? theme.settingsNavItemBackgroundSelected
              : theme.settingsNavItemBackgroundHover,
          },
        })
      }
    >
      <Icon width={19} height={19} />
      {title}
    </NavLink>
  );
}
