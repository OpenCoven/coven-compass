import { useEffect, useRef, type MouseEvent } from "react";

/**
 * Radix starts listening for a press outside a dialog one timer tick after its content mounts, so a press on the
 * backdrop that arrives before then goes unanswered. The backdrop is the dialog's own dismiss surface: a click that
 * starts and ends on it while Radix may not yet be listening dismisses here.
 *
 * Use the result's `props` on an element around the dialog's Root (React events cross the portal, so the
 * backdrop's events reach it), and its `dismiss` for every other way the dialog reports a dismissal (the Root's
 * `onOpenChange`). A drag that starts inside the content and ends on the backdrop is a click on their common
 * ancestor, not on the backdrop.
 */
export function useBackdropPress(open: boolean, onDismiss: () => void) {
  const armed = useRef(false);
  const early = useRef(false);
  // A dismissal is reported once. The islands draw with flushSync, so a dismissal that closed the overlay has
  // already redrawn it closed by the time a second report could arrive.
  const live = useRef(open);
  live.current = open;
  const dismiss = () => {
    if (live.current) onDismiss();
  };
  // Radix's listener timer may be queued after this effect's: when an open Root's content mounts, Radix's
  // Presence mounts it one commit later. So this arms one timer hop later than it starts, by when Radix is
  // listening. A press in between may be seen by both; `dismiss` reports it once.
  useEffect(() => {
    armed.current = false;
    if (!open) return;
    let inner: ReturnType<typeof setTimeout> | undefined;
    const outer = setTimeout(() => { inner = setTimeout(() => { armed.current = true; }); });
    return () => { clearTimeout(outer); clearTimeout(inner); };
  }, [open]);
  return {
    dismiss,
    props: {
      onPointerDownCapture: () => { early.current = open && !armed.current; },
      onClick: (event: MouseEvent) => {
        if (!early.current || !(event.target instanceof Element) || !event.target.matches('[data-slot$="-overlay"]')) return;
        early.current = false;
        dismiss();
      },
    },
  };
}
