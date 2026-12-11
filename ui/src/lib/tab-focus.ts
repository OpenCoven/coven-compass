import type { FocusEvent, KeyboardEvent, MouseEvent, PointerEvent } from "react";

// How long a key or a press may take to move focus, in ms. Past it, a focus is not that key's or that press's.
const EXPECTED = 1000;

/**
 * Radix Tabs selects a tab when the tab takes focus, and keeps the last focused tab as the row's Tab stop. Both
 * are right while the arrow keys walk the row. They are wrong when focus arrives any other way: a sheet that
 * reopens puts focus back on the control that had it, and the page can change the selection itself. A stale tab
 * would then be selected, or Shift+Tab would land on it. The page's tabs never did either.
 *
 * Spread these on every TabsTrigger. A tab that takes focus is selected only after an arrow key, Home or End, or
 * a press on it. Any other focus that lands on a tab that is not selected goes on to the selected one, which
 * also makes that one the Tab stop again.
 */
export function tabFocus(selected: boolean) {
  const row = (node: HTMLElement) => node.closest<HTMLElement>('[role="tablist"]');
  const expect = (node: HTMLElement) => {
    const list = row(node);
    if (list) list.dataset.walk = String(performance.now());
  };
  const expected = (node: HTMLElement) => {
    const list = row(node), since = Number(list?.dataset.walk);
    if (list) delete list.dataset.walk;
    return performance.now() - since < EXPECTED;
  };
  return {
    onKeyDown(event: KeyboardEvent<HTMLElement>) {
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) expect(event.currentTarget);
      // Page Up and Page Down scroll what the row sits in, as on any button. Radix would jump to the first or last
      // tab. Its handler skips a key that is marked handled; the mark is set here without cancelling the scroll.
      else if (event.key === "PageUp" || event.key === "PageDown") (event as { defaultPrevented: boolean }).defaultPrevented = true;
    },
    onPointerDown(event: PointerEvent<HTMLElement>) {
      expect(event.currentTarget);
    },
    // WebKit does not focus a button it clicks, so a press may never be followed by a focus.
    onClick(event: MouseEvent<HTMLElement>) {
      expected(event.currentTarget);
    },
    onFocus(event: FocusEvent<HTMLElement>) {
      const tab = event.currentTarget;
      if (expected(tab) || selected) return;
      event.preventDefault();
      // The page may select this tab itself in the same turn (it draws, then moves focus, or the other way round).
      queueMicrotask(() => {
        if (document.activeElement !== tab || tab.getAttribute("aria-selected") === "true") return;
        row(tab)?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
      });
    },
  };
}
