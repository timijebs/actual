import { useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';

/**
 * Reformatting an input's value moves the caret to the end. The returned
 * function puts it at the given position once the new value has rendered.
 */
export function useCaretAfterRender(
  inputRef: RefObject<HTMLInputElement | null>,
) {
  // A new object each time, so the effect runs even when the reformatted
  // value is unchanged and only the caret has to be put back
  const [pending, setPending] = useState<{ caret: number } | null>(null);

  useLayoutEffect(() => {
    if (pending) {
      inputRef.current?.setSelectionRange(pending.caret, pending.caret);
    }
  }, [inputRef, pending]);

  return (caret: number) => setPending({ caret });
}

export function getInputType(event: Event) {
  return event instanceof InputEvent ? event.inputType : '';
}
