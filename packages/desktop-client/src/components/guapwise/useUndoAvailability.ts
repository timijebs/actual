import { useEffect, useState } from 'react';

import { listen, send } from '@actual-app/core/platform/client/connection';

type UndoAvailability = { canUndo: boolean; canRedo: boolean };

/**
 * Whether Undo and Redo have anything to do, kept up to date as changes come
 * in (local edits, syncs, undos and redos), so the buttons can grey out.
 */
export function useUndoAvailability(): UndoAvailability {
  const [availability, setAvailability] = useState<UndoAvailability>({
    canUndo: false,
    canRedo: false,
  });

  useEffect(() => {
    let isLive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const refresh = () => {
      clearTimeout(timer);
      // Changes often come in bursts: ask once they settle.
      timer = setTimeout(async () => {
        const next = await send('undo-availability');
        if (isLive) {
          setAvailability(current =>
            current.canUndo === next.canUndo && current.canRedo === next.canRedo
              ? current
              : next,
          );
        }
      }, 150);
    };

    refresh();
    const offSync = listen('sync-event', event => {
      if (event.type === 'applied' || event.type === 'success') {
        refresh();
      }
    });
    const offUndo = listen('undo-event', refresh);
    return () => {
      isLive = false;
      clearTimeout(timer);
      offSync();
      offUndo();
    };
  }, []);

  return availability;
}
