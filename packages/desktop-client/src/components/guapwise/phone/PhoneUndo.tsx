import { useTranslation } from 'react-i18next';

import { useUndoAvailability } from '#components/guapwise/useUndoAvailability';
import { useUndo } from '#hooks/useUndo';

import { IconButton } from './ui';

// Bare, like Help beside them
const bare = { background: 'transparent' };

/**
 * Takes back the last change, from any phone screen, once there is one.
 * With Redo beside it where there is room. Both come and go together, or
 * Undo would jump aside under a thumb that taps it again.
 */
export function PhoneUndo({ hasRedo = false }: { hasRedo?: boolean }) {
  const { t } = useTranslation();
  const { undo, redo } = useUndo();
  const { canUndo, canRedo } = useUndoAvailability();

  if (!canUndo && !(hasRedo && canRedo)) return null;

  return (
    <>
      <IconButton
        icon="undo"
        label={t('Undo')}
        disabled={!canUndo}
        onClick={undo}
        style={bare}
      />
      {hasRedo && (
        <IconButton
          icon="redo"
          label={t('Redo')}
          disabled={!canRedo}
          onClick={redo}
          style={bare}
        />
      )}
    </>
  );
}
