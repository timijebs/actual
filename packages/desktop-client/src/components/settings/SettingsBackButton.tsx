import { useLocation } from 'react-router';

import { MobileBackButton } from '#components/mobile/MobileBackButton';
import { useNavigate } from '#hooks/useNavigate';

/** Back to Settings, or to More for the screens opened from there. */
export function SettingsBackButton() {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  return (
    <MobileBackButton
      onPress={() =>
        navigate(pathname.startsWith('/settings/') ? '/settings' : '/more')
      }
    />
  );
}
