import { ArrowRight, Check, Inbox, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent } from "@/components/ui/drawer";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { useIsMobile } from "@/hooks/use-mobile";
import { useBackdropPress } from "@/lib/backdrop-press";
import { dialogKeys } from "@/lib/dialog-keys";
import { cn } from "@/lib/utils";

/** What a hover card says about the familiar or the mission behind a link. */
export type SubjectCard =
  | { kind: "familiar"; name: string; avatar: string; roles: string; seats: string }
  | { kind: "mission"; name: string; state: string; lead: string; leadAvatar: string; agents: number; requests: number };

export type ApprovalFact = {
  label: string;
  /** "" when the recording does not say. */
  value: string;
  /** Present when the value opens its mission or familiar. */
  onOpen?: () => void;
  card?: SubjectCard;
};

export type ApprovalDecision = {
  hold: string;
  allow: string;
  enabled: boolean;
  /** Why the decision is closed, or "". */
  note: string;
  link: { label: string; onOpen: () => void } | null;
  onHold: () => void;
  onAllow: () => void;
};

export type ApprovalDialogModel = {
  open: boolean;
  title: string;
  /** Where the request comes from, e.g. "Local simulation · Oldest pending request". */
  source: string;
  facts: ApprovalFact[];
  /** The request's own card, built by requestConfirmation() in dist/index.html: what is asked, its evidence and
      the reply editor. The island only places it. */
  card: HTMLElement | null;
  decision: ApprovalDecision | null;
  /** Requests waiting in the inbox this dialog leads to. */
  pending: number;
  onInbox: () => void;
  onClose: () => void;
};

const closed: ApprovalDialogModel = { open: false, title: "", source: "", facts: [], card: null, decision: null, pending: 0, onInbox: () => {}, onClose: () => {} };

// Depth comes from surfaces, as in the kit's request dialog: a raised panel on the dialog, a darker footer.
const panel = "rounded-xl bg-card px-4 py-1.5 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.05),0_1px_2px_0_rgb(0_0_0/0.3)] ring-1 ring-white/[0.06]";
const eyebrow = "text-[10.5px] font-medium tracking-[0.08em] text-subtle uppercase";
const hoverCard = "w-72 rounded-xl border-white/[0.08] p-4 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.05),0_16px_40px_-12px_rgb(0_0_0/0.6)]";
// The app's dialogs mark keyboard focus with its own outline (dist/modal-surfaces.css), on island buttons too.
const plainFocus = "focus-visible:border-transparent focus-visible:ring-0";

/** A familiar's seal, drawn by the app (avatar() in dist/index.html). */
function Seal({ svg, className }: { svg: string; className?: string }) {
  return <span aria-hidden className={cn("inline-flex shrink-0 [&_svg]:size-full!", className)} dangerouslySetInnerHTML={{ __html: svg }} />;
}

// Hover cards: a familiar's or a mission's summary, wherever its name is a link. Radix skips touch pointers, so
// on phones the name stays a plain link. A card is the top layer while it shows, so it would take Escape for
// itself; it hands the key to the dialog instead, so one press dismisses the dialog as it always did (invariant 9).
function SubjectHover({ card, onEscape, children }: { card?: SubjectCard; onEscape: () => void; children: ReactNode }) {
  if (!card) return <>{children}</>;
  return (
    <HoverCard openDelay={200} closeDelay={100}>
      <HoverCardTrigger asChild>{children}</HoverCardTrigger>
      <HoverCardContent
        side="top"
        align="end"
        sideOffset={8}
        className={hoverCard}
        onEscapeKeyDown={event => {
          event.preventDefault();
          onEscape();
        }}
      >
        {card.kind === "familiar" ? (
          <div className="flex gap-3">
            <Seal svg={card.avatar} className="size-10" />
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-sm font-medium">{card.name}</span>
              <span className="text-xs text-muted-foreground">{card.roles}</span>
              <span className="text-xs text-subtle">{card.seats}</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">{card.name}</span>
              <Badge variant="outline" className={cn("shrink-0 font-normal", card.requests ? "text-warning" : "text-muted-foreground")}>{card.state}</Badge>
            </div>
            {card.lead ? (
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <Seal svg={card.leadAvatar} className="size-5" />
                Led by {card.lead}
              </span>
            ) : null}
            <dl className="grid grid-cols-2 gap-2">
              {[["Agents", card.agents], ["Requests", card.requests]].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-background/60 px-3 py-2 shadow-[inset_0_1px_2px_0_rgb(0_0_0/0.35)]">
                  <dt className={eyebrow}>{label}</dt>
                  <dd className="font-mono text-sm">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </HoverCardContent>
    </HoverCard>
  );
}

/** A host for a node the vanilla app built. React never reconciles what it did not create. */
function Slot({ id, node }: { id: string; node: HTMLElement | null }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (node) host.current?.replaceChildren(node);
    else host.current?.replaceChildren();
  }, [node]);
  return <div id={id} ref={host} />;
}

/**
 * The approval dialog (#approvalDialog), after the kit's request review (RequestDialog in ui/src/kit/kit-app.tsx):
 * shadcn's responsive dialog, a centred Dialog from 768px up and a bottom Drawer on phones, with the request
 * first, its facts in a raised panel, hover cards on the mission and the familiar, and the decision in the footer.
 *
 * dist/priority-approval.js keeps which request is open, when the dialog opens and closes, and where focus goes
 * afterwards; it draws this from a model. The request's card stays the app's shared requestConfirmation() card,
 * so its two disclosures ("Request evidence", "Other response") are the same controls as in the inbox.
 */
export function ApprovalDialog({ model }: { model: ApprovalDialogModel | null }) {
  const m = model ?? closed;
  // The shell is chosen while the dialog is closed: swapping it under an open request would rebuild the dialog.
  const narrow = useIsMobile();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => {
    if (!m.open) setDrawer(narrow);
  }, [m.open, narrow]);

  const Root = drawer ? Drawer : Dialog;
  const content = {
    id: "approvalDialog",
    "aria-labelledby": "approvalHeading",
    "aria-describedby": "approvalSource",
    // The title takes reading focus on open; priority-approval.js hands focus back on close.
    onOpenAutoFocus: (event: Event) => {
      event.preventDefault();
      document.getElementById("approvalHeading")?.focus({ preventScroll: true });
    },
    onCloseAutoFocus: (event: Event) => event.preventDefault(),
    onEscapeKeyDown: (event: KeyboardEvent) => {
      if (event.isComposing) event.preventDefault();
    },
  };
  const shell = "flex flex-col gap-0 overflow-hidden bg-popover p-0 text-sm text-foreground short:overflow-y-auto";

  // The keys are handled one level inside the dialog, so Radix's own Tab loop (which would run after this one
  // and step past the last control) never sees them.
  const body = (
    <div className="contents" onKeyDown={dialogKeys}>
      {/* First in the tab order, as in the native dialog this replaces; it sits in the top right corner. */}
      <DialogClose asChild>
        <Button
          id="approvalClose"
          variant="ghost"
          size="icon"
          aria-label="Close approval"
          className={cn("absolute top-3 right-3 z-10 size-8 text-muted-foreground hover:text-foreground compact:size-11", drawer && "top-5", plainFocus)}
        >
          <X aria-hidden />
        </Button>
      </DialogClose>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto *:shrink-0 short:flex-none short:overflow-visible">
        <DialogHeader className={cn("gap-2 px-6 pb-5 text-left", drawer ? "pt-3" : "pt-6")}>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pr-10 text-xs">
            <span className="inline-flex items-center gap-2 font-medium text-warning">
              <span className="relative flex size-1.5" aria-hidden>
                <span className="absolute inset-0 rounded-full bg-warning/40 blur-[3px]" />
                <span className="relative size-1.5 rounded-full bg-warning" />
              </span>
              Awaiting approval
            </span>
            <DialogDescription id="approvalSource" className="text-xs text-subtle">{m.source}</DialogDescription>
          </div>
          <DialogTitle id="approvalHeading" tabIndex={-1} className="pr-8 text-[22px] leading-tight font-semibold tracking-[-0.01em] [overflow-wrap:anywhere]">
            {m.title}
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-3 px-6 pb-5 *:shrink-0">
          <Slot id="approvalDecision" node={m.card} />
          <dl id="approvalFacts" className={cn(panel, "grid text-[13px] sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-3 sm:gap-x-8")}>
            {m.facts.map(fact => (
              <div key={fact.label} className="flex min-w-0 items-baseline justify-between gap-4 border-t border-white/[0.05] py-1.5 first:border-t-0 sm:nth-[3n+1]:border-t-0">
                <dt className="shrink-0 text-muted-foreground">{fact.label}</dt>
                <dd className={cn("min-w-0 text-right [overflow-wrap:anywhere]", !fact.value && "text-muted-foreground")}>
                  {fact.value && fact.onOpen ? (
                    <SubjectHover card={fact.card} onEscape={m.onClose}>
                      <button type="button" className="approval-subject max-w-full text-right [overflow-wrap:anywhere]" onClick={fact.onOpen}>
                        {fact.value}
                      </button>
                    </SubjectHover>
                  ) : (
                    fact.value || "Not recorded"
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <DialogFooter className="shrink-0 gap-3 border-t border-white/[0.06] bg-black/25 px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:items-center sm:justify-between">
        <Button
          id="approvalInbox"
          variant="ghost"
          size="sm"
          aria-label={"Open inbox, " + m.pending + (m.pending === 1 ? " pending request" : " pending requests")}
          onClick={m.onInbox}
          className={cn("group/inbox gap-2 self-center rounded-full pr-2.5 pl-2 text-muted-foreground hover:bg-white/[0.05] hover:text-foreground sm:-ml-2 sm:self-auto compact:h-11", plainFocus)}
        >
          <Inbox aria-hidden />
          Open inbox
          <span aria-hidden className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white/[0.06] px-1.5 font-mono text-[11px] leading-none text-muted-foreground ring-1 ring-white/[0.08] ring-inset group-hover/inbox:text-foreground">
            {m.pending}
          </span>
          <ArrowRight aria-hidden className="-ml-0.5 size-3.5! text-subtle transition-[translate,color] group-hover/inbox:translate-x-0.5 group-hover/inbox:text-foreground" />
        </Button>
        {m.decision ? (
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
            {m.decision.note || m.decision.link ? (
              <span className="mr-1 min-w-0 basis-full text-right text-xs text-muted-foreground sm:basis-auto">
                {m.decision.note}
                {m.decision.link ? (
                  <button type="button" className="approval-subject" onClick={m.decision.link.onOpen}>
                    {m.decision.link.label}
                  </button>
                ) : null}
              </span>
            ) : null}
            <Button variant="outline" disabled={!m.decision.enabled} onClick={m.decision.onHold} className={cn("flex-1 bg-transparent sm:flex-none compact:h-11", plainFocus)}>
              {m.decision.hold}
            </Button>
            <Button
              disabled={!m.decision.enabled}
              onClick={m.decision.onAllow}
              className={cn("flex-1 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.3),0_1px_2px_0_rgb(0_0_0/0.4)] sm:flex-none compact:h-11", plainFocus)}
            >
              <Check aria-hidden />
              {m.decision.allow}
            </Button>
          </div>
        ) : null}
      </DialogFooter>

    </div>
  );

  const backdrop = useBackdropPress(m.open, m.onClose);
  return (
    <div className="contents" {...backdrop}>
    <Root open={m.open} onOpenChange={next => { if (!next) m.onClose(); }}>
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
