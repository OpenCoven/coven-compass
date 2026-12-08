import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";

import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Drawer, DrawerContent } from "@/components/ui/drawer";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { dialogKeys } from "@/lib/dialog-keys";
import { cn } from "@/lib/utils";

/** What the island is drawn as: "drawer" on phones, otherwise the shell it asked for. */
export type Shell = "dialog" | "sheet" | "drawer";

/**
 * The shell the app's overlay islands share: shadcn's responsive dialog. From 768px up it is a centred Dialog
 * or a Sheet on the right edge; on phones it is a bottom Drawer.
 *
 * The vanilla module that owns the overlay keeps when it opens and closes and where focus goes. It draws the
 * island from a model with `open`, and `onDismiss` reports Escape, a backdrop press and a pull on the drawer's
 * handle (invariant 9: a drag that starts inside does not dismiss, and the module hands focus back to the
 * opener). The overlay is in the page only while it is open, inside #compassPortals.
 *
 * Radix starts listening for a press outside one timer tick after the content mounts, so a press on the backdrop
 * that arrived before that tick went unanswered. The backdrop is the overlay's own dismiss surface, so a click
 * that starts and ends on it also dismisses here, from the first frame. `onDismiss` is reported once.
 */
export function IslandDialog({
  id,
  open,
  onDismiss,
  labelledBy,
  describedBy,
  shell = "dialog",
  phone = "drawer",
  className,
  drawerClassName,
  children,
}: {
  id: string;
  open: boolean;
  onDismiss: () => void;
  labelledBy: string;
  describedBy?: string;
  shell?: "dialog" | "sheet";
  /** What it is on phones: the bottom Drawer, or the same Dialog or Sheet for content that needs the whole screen. */
  phone?: "drawer" | "dialog";
  /** Classes for the Dialog or Sheet; the Drawer keeps its own width and docking. */
  className?: string;
  /** Classes for the Drawer, such as a height for content that scrolls inside it. */
  drawerClassName?: string;
  children: (shell: Shell) => ReactNode;
}) {
  // The shell is chosen while the overlay is closed: swapping it under open content would rebuild that content.
  const narrow = useIsMobile();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => {
    if (!open) setDrawer(narrow && phone === "drawer");
  }, [open, narrow, phone]);

  const drawn: Shell = drawer ? "drawer" : shell;
  const live = useRef(open);
  live.current = open;
  const dismiss = () => {
    if (live.current) onDismiss();
  };
  // React events cross the portal, so the backdrop's click reaches this wrapper in the island's host. A drag
  // that starts inside the content and ends on the backdrop is a click on their common ancestor, not on it.
  const backdrop = (event: MouseEvent) => {
    if (event.target instanceof Element && event.target.matches('[data-slot$="-overlay"]')) dismiss();
  };
  const content = {
    id,
    "aria-labelledby": labelledBy,
    "aria-describedby": describedBy,
    // The vanilla module places focus when it opens the overlay and hands it back when it closes.
    onOpenAutoFocus: (event: Event) => event.preventDefault(),
    onCloseAutoFocus: (event: Event) => event.preventDefault(),
    onEscapeKeyDown: (event: KeyboardEvent) => {
      if (event.isComposing) event.preventDefault();
    },
  };
  const surface = "flex flex-col gap-0 overflow-hidden bg-popover p-0 text-sm text-foreground";
  // Keys are handled one level inside the content, so Radix's own Tab loop never also moves focus.
  const body = (
    <div className="contents" onKeyDown={dialogKeys}>
      {children(drawn)}
    </div>
  );
  const Root = drawn === "drawer" ? Drawer : drawn === "sheet" ? Sheet : Dialog;

  return (
    <div className="contents" onClick={backdrop}>
    <Root open={open} onOpenChange={next => { if (!next) dismiss(); }}>
      {drawn === "drawer" ? (
        <DrawerContent {...content} className={cn(surface, "max-h-[min(calc(100%-3rem),calc(100dvh-3rem))] border-white/[0.08] shadow-[inset_0_1px_0_0_rgb(255_255_255/0.05),0_-24px_64px_-12px_rgb(0_0_0/0.7)]", drawerClassName)}>
          {body}
        </DrawerContent>
      ) : drawn === "sheet" ? (
        <SheetContent {...content} side="right" showCloseButton={false} className={cn(surface, "border-white/[0.08] pr-[env(safe-area-inset-right)] shadow-[0_0_64px_-12px_rgb(0_0_0/0.7)]", className)}>
          {body}
        </SheetContent>
      ) : (
        <DialogContent {...content} showCloseButton={false} className={cn(surface, "max-h-[min(calc(100%-2rem),calc(100dvh-2rem))] rounded-2xl shadow-[0_24px_64px_-12px_rgb(0_0_0/0.7)]", className)}>
          {body}
        </DialogContent>
      )}
    </Root>
    </div>
  );
}
