import { Inbox, Search, X } from "lucide-react";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogContent, DialogHeader, DialogTitle, Dialog } from "@/components/ui/dialog";
import { Drawer, DrawerContent } from "@/components/ui/drawer";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { useIsMobile } from "@/hooks/use-mobile";
import { useBackdropPress } from "@/lib/backdrop-press";
import { dialogKeys } from "@/lib/dialog-keys";
import { fieldFocus } from "./field-focus";
import { cn } from "@/lib/utils";

export type ReviewQueueModel = {
  open: boolean;
  /** Opened from a Project on the map: the close control reads "Back to map". */
  fromMap: boolean;
  /** Where the requests come from ("Local simulation", "Imported recording"), or "" for the Coven inbox. */
  source: string;
  /** The filter's text when the queue opens, kept across a visit to an event's history. */
  filter: string;
  onFilter: (value: string) => void;
  onViewDecision: () => void;
  onClose: () => void;
  /** Escape, a backdrop press or a drag on the drawer's handle: one step back, as Escape always was. */
  onDismiss: () => void;
};

const closed: ReviewQueueModel = { open: false, fromMap: false, source: "", filter: "", onFilter: () => {}, onViewDecision: () => {}, onClose: () => {}, onDismiss: () => {} };
// The app's dialogs mark keyboard focus with its own outline (dist/atlas.css, "#reviewQueue :focus-visible").
const plainFocus = "focus-visible:border-transparent focus-visible:ring-0";

/**
 * The review queue (#reviewQueue): the Coven inbox, a Project's inbox from the map, and a mission's inbox. It
 * shares the approval dialog's shell, shadcn's responsive dialog: a centred Dialog from 768px up and a bottom
 * Drawer on phones.
 *
 * dist/review-queue-ui.js keeps the queue itself: which requests it lists, the request that is open, the texts
 * of the heading, scope and status, focus, and what closing returns to. It writes those into the parts below
 * by ID, as it did when they were static markup, so they are rendered once with no content of their own.
 * The queue is in the page only while it is open.
 */
export function ReviewQueue({ model }: { model: ReviewQueueModel | null }) {
  const m = model ?? closed;
  // The shell is chosen while the queue is closed: swapping it under an open request would rebuild the queue.
  const narrow = useIsMobile();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => {
    if (!m.open) setDrawer(narrow);
  }, [m.open, narrow]);

  const Root = drawer ? Drawer : Dialog;
  const content = {
    id: "reviewQueue",
    "aria-labelledby": "queueHeading",
    "aria-describedby": undefined,
    // QA and the app find the open queue as #reviewQueue[open], as when it was a native dialog.
    open: true,
    // review-queue-ui.js places focus: the filter, a row, or the open request's title.
    onOpenAutoFocus: (event: Event) => event.preventDefault(),
    onCloseAutoFocus: (event: Event) => event.preventDefault(),
    onEscapeKeyDown: (event: KeyboardEvent) => {
      if (event.isComposing) event.preventDefault();
    },
  };
  const shell = "flex flex-col gap-0 overflow-hidden bg-popover p-0 text-sm text-foreground";

  // The keys are handled one level inside the dialog, so Radix's own Tab loop (which would run after this one
  // and step past the last control) never sees them.
  const body = (
    <div className="contents" onKeyDown={dialogKeys}>
      <DialogHeader className={cn("shrink-0 gap-2 px-6 pb-4 text-left", drawer ? "pt-3" : "pt-6")}>
        <div className={cn("flex min-h-6 flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground", m.fromMap ? "pr-28" : "pr-10")}>
          <span className="inline-flex min-w-0 items-center gap-2">
            <Inbox aria-hidden className="size-[15px] text-primary" />
            <span id="queueScope" className="[overflow-wrap:anywhere]" />
          </span>
          <Badge id="queueSource" variant="outline" hidden={!m.source} className="border-white/[0.08] bg-white/[0.04] font-normal text-muted-foreground">
            {m.source}
          </Badge>
        </div>
        <DialogTitle id="queueHeading" tabIndex={-1} className="text-[calc(22px*var(--fs,1))] leading-tight font-semibold tracking-[-0.01em] text-balance outline-none [overflow-wrap:anywhere]" />
      </DialogHeader>
      {m.fromMap ? (
        <Button id="queueClose" variant="outline" size="sm" aria-label="Back to map" onClick={m.onClose} className={cn("absolute top-4 right-4 z-10 bg-transparent compact:h-11", drawer && "top-6", plainFocus)}>
          Back to map
        </Button>
      ) : (
        <Button
          id="queueClose"
          variant="ghost"
          size="icon"
          aria-label="Close queue"
          onClick={m.onClose}
          className={cn("absolute top-3 right-3 z-10 size-8 text-muted-foreground hover:text-foreground compact:size-11", drawer && "top-5", plainFocus)}
        >
          <X aria-hidden />
        </Button>
      )}

      <div id="queueTools" className="shrink-0 px-6">
        <label htmlFor="queueFilter" className="sr-only">Filter requests</label>
        <InputGroup className={cn("h-9.5 border-input! bg-background/70 [box-shadow:inset_0_1px_3px_0_rgb(0_0_0/0.4)]! compact:h-11", fieldFocus)}>
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            id="queueFilter"
            type="search"
            placeholder="Filter requests"
            autoComplete="off"
            defaultValue={m.filter}
            onInput={event => m.onFilter(event.currentTarget.value)}
            className="focus-visible:outline-none! compact:text-base"
          />
        </InputGroup>
      </div>
      <p id="queueStatus" role="status" />
      <div id="queueOutcome" hidden>
        <span id="queueOutcomeText" role="status" />
        <Button id="queueViewDecision" variant="outline" size="sm" onClick={m.onViewDecision} className={cn("bg-transparent compact:h-11", plainFocus)}>
          View decision
        </Button>
      </div>
      <div id="queueList" />
      <div id="queueDetail" hidden />
    </div>
  );

  const backdrop = useBackdropPress(m.open, m.onDismiss);
  return (
    <div className="contents" {...backdrop.props}>
    <Root open={m.open} onOpenChange={next => { if (!next) backdrop.dismiss(); }}>
      {drawer ? (
        <DrawerContent {...content} className={cn(shell, "max-h-[min(calc(100%-3rem),calc(100dvh-3rem))] border-white/[0.08] shadow-[inset_0_1px_0_0_rgb(255_255_255/0.05),0_-24px_64px_-12px_rgb(0_0_0/0.7)]")}>
          {body}
        </DrawerContent>
      ) : (
        <DialogContent {...content} showCloseButton={false} className={cn(shell, "max-h-[min(calc(100%-2rem),calc(100dvh-2rem))] rounded-2xl shadow-[0_24px_64px_-12px_rgb(0_0_0/0.7)] sm:max-w-[38rem]")}>
          {body}
        </DialogContent>
      )}
    </Root>
    </div>
  );
}
