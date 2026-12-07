import type { KeyboardEvent } from "react";

function isTabStop(el: HTMLElement) {
  if (el.tabIndex < 0 || el.closest("[hidden],[inert]") || !el.getClientRects().length || getComputedStyle(el).visibility !== "visible") return false;
  // WebKit can report layout boxes for controls in a collapsed disclosure.
  for (let closed = el.closest("details:not([open])"); closed; closed = closed.parentElement?.closest("details:not([open])") ?? null) {
    if (!closed.querySelector(":scope > summary")?.contains(el)) return false;
  }
  return true;
}

/**
 * Keys inside an island dialog, as the app's native dialogs handled them. Put it on an element inside the
 * dialog's content that wraps every control:
 * - no key reaches the page's own shortcuts (the map, the timeline, the rails);
 * - Tab walks every control in order and wraps. WebKit's default keyboard preference skips buttons, so the
 *   dialog moves focus itself instead of leaving it to the browser.
 */
export function dialogKeys(event: KeyboardEvent<HTMLElement>) {
  event.stopPropagation();
  if (event.key !== "Tab") return;
  const controls = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>("button:enabled,a[href],input:enabled,select:enabled,textarea:enabled,summary,[role=tabpanel]"),
  ).filter(isTabStop);
  if (!controls.length) return;
  event.preventDefault();
  const index = controls.indexOf(document.activeElement as HTMLElement);
  const next = index < 0 ? (event.shiftKey ? controls.length - 1 : 0) : (index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
  controls[next].focus();
}
