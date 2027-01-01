import { useTranslation } from 'react-i18next';

import { useUndoAvailability } from '#components/guapwise/useUndoAvailability';
import { useUndo } from '#hooks/useUndo';

import { IconButton } from './ui';

/** Takes back the last change, from any phone screen, once there is one. */
export function PhoneUndo() {
  const { t } = useTranslation();
  const { undo } = useUndo();
  const { canUndo } = useUndoAvailability();

  if (!canUndo) return null;

  return (
    <IconButton
      icon="undo"
      label={t('Undo')}
      onClick={undo}
      // Bare, like Help beside it
      style={{ background: 'transparent' }}
    />
  );
}
