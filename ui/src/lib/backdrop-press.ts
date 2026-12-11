import { useEffect, useRef, type MouseEvent } from "react";

/**
 * Radix starts listening for a press outside a dialog one timer tick after its content mounts, so a press on the
 * backdrop that arrives before that tick goes unanswered. The backdrop is the dialog's own dismiss surface: a
 * click that starts and ends on it in that first moment dismisses here. Once Radix is listening this does
 * nothing, so one press is never reported twice.
 *
 * Spread the result on an element around the dialog's Root. React events cross the portal, so the backdrop's
 * events reach it. A drag that starts inside the content and ends on the backdrop is a click on their common
 * ancestor, not on the backdrop.
 */
export function useBackdropPress(open: boolean, onDismiss: () => void) {
  const armed = useRef(false);
  const early = useRef(false);
  // The dialog's own effects run before this one, so its timer is ahead of this one in the queue.
  useEffect(() => {
    armed.current = false;
    if (!open) return;
    const timer = setTimeout(() => { armed.current = true; });
    return () => clearTimeout(timer);
  }, [open]);
  return {
    onPointerDownCapture: () => { early.current = open && !armed.current; },
    onClick: (event: MouseEvent) => {
      if (!early.current || !(event.target instanceof Element) || !event.target.matches('[data-slot$="-overlay"]')) return;
      early.current = false;
      onDismiss();
    },
  };
}
