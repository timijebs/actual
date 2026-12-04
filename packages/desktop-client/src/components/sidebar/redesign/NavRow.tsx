import type { ComponentType, SVGProps } from 'react';
import { useMatch } from 'react-router';

import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { radius, spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';

import { Link } from '#components/common/Link';

type NavRowProps = {
  title: string;
  Icon:
    | ComponentType<SVGProps<SVGElement>>
    | ComponentType<SVGProps<SVGSVGElement>>;
  to: string;
  /** Only highlight on this exact path, not on paths below it. */
  isExact?: boolean;
};

export function NavRow({ title, Icon, to, isExact = false }: NavRowProps) {
  const isActive = useMatch({ path: to, end: isExact }) !== null;

  return (
    <View style={{ flexShrink: 0 }}>
      <Link
        variant="internal"
        to={to}
        isExactPathMatch={isExact}
        style={{
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          // GuapWise: roomier, YNAB-sized main links.
          gap: spacing.md,
          padding: `10px ${spacing.md}px`,
          borderRadius: radius.sm,
          marginBottom: 2,
          fontSize: 16,
          fontWeight: 600,
          textDecoration: 'none',
          color: theme.sidebarItemText,
          ':hover': { backgroundColor: theme.sidebarItemBackgroundHover },
        }}
        activeStyle={{
          backgroundColor: theme.sidebarItemBackgroundSelected,
          color: theme.sidebarItemTextSelected,
          fontWeight: 600,
        }}
      >
        <Icon
          width={20}
          height={20}
          style={{
            flexShrink: 0,
            color: isActive ? 'inherit' : theme.sidebarItemTextSubdued,
          }}
        />
        <Text style={styles.ellipsisText}>{title}</Text>
      </Link>
    </View>
  );
}
