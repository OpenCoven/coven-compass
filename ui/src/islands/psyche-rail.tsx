import { ArrowUp, Minimize2, PanelRight, PanelRightClose, PictureInPicture2, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Kbd } from "@/components/ui/kbd";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { tabFocus } from "@/lib/tab-focus";
import { cn } from "@/lib/utils";

export type PsycheTab = "chat" | "needs" | "project" | "fams";

export type PsycheRailModel = {
  tab: PsycheTab;
  /** Requests waiting in the Inbox. */
  inbox: number;
  /** Docked beside the workspace (true), or floating as a chat window. */
  docked: boolean;
  /** Which tab shows stays in dist/index.html (setTab); the island reports the one that was chosen. */
  onTab: (tab: PsycheTab) => void;
};

const empty: PsycheRailModel = { tab: "chat", inbox: 0, docked: true, onTab: () => {} };

// The vanilla code hands focus to these controls when the panel opens or changes mode. After a pointer that
// focus is not :focus-visible, so the tip stays shut.
const quietFocus = (event: React.FocusEvent<HTMLElement>) => {
  if (!event.currentTarget.matches(":focus-visible")) event.preventDefault();
};

function WindowAction({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          id={id}
          variant="ghost"
          size="icon"
          aria-label={label}
          onFocus={quietFocus}
          className="size-7 shrink-0 text-muted-foreground hover:text-foreground compact:size-11"
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

// Underlined tabs (the line variant) that fill the header's height; the selected tab's line sits on the row's
// bottom border, as in the kit. Four tabs and the window's three buttons share a 400px rail, so the tabs are
// only as wide as their words; a phone's sheet takes the smaller label the app used there before.
const trigger =
  "h-full flex-none rounded-none px-1.5 text-[calc(13px*var(--fs,1))] max-[560px]:px-1 max-[560px]:text-xs after:bg-primary group-data-[orientation=horizontal]/tabs:after:bottom-0 focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-inset focus-visible:outline-none";

const tabs: { tab: PsycheTab; id: string; panel: string; label: string }[] = [
  { tab: "chat", id: "tabChat", panel: "stream", label: "Conversation" },
  { tab: "needs", id: "tabNeeds", panel: "notif", label: "Inbox" },
  { tab: "project", id: "tabProject", panel: "castPane", label: "Project" },
  { tab: "fams", id: "tabFams", panel: "fams", label: "Familiars" },
];

// How far a fading end of the tab row reaches, in px. The selected tab is kept clear of it.
const FADE = 24;
const fades = cn(
  "data-[more=end]:[mask-image:linear-gradient(to_right,black_calc(100%_-_24px),transparent)]",
  "data-[more=start]:[mask-image:linear-gradient(to_left,black_calc(100%_-_24px),transparent)]",
  "data-[more=both]:[mask-image:linear-gradient(to_right,transparent,black_24px,black_calc(100%_-_24px),transparent)]",
);

/**
 * The tab row scrolls sideways when its tabs do not fit (a narrow rail, or larger text). An end with tabs out of
 * view fades, so the row reads as cut off there, and the selected tab is brought into view when it changes.
 */
function useTabOverflow(selected: string) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = row.current;
    if (!list) return;
    const read = () => {
      const start = list.scrollLeft > 1, end = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
      list.dataset.more = start && end ? "both" : start ? "start" : end ? "end" : "none";
    };
    read();
    list.addEventListener("scroll", read, { passive: true });
    const sizes = new ResizeObserver(read);
    sizes.observe(list);
    for (const tab of list.children) sizes.observe(tab);
    return () => {
      list.removeEventListener("scroll", read);
      sizes.disconnect();
    };
  }, []);
  useEffect(() => {
    const list = row.current, tab = list?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!list || !tab || list.scrollWidth <= list.clientWidth) return;
    const around = list.getBoundingClientRect(), at = tab.getBoundingClientRect();
    if (at.left < around.left + FADE) list.scrollLeft -= around.left + FADE - at.left;
    else if (at.right > around.right - FADE) list.scrollLeft += at.right - (around.right - FADE);
  }, [selected]);
  return row;
}

/**
 * The Psyche rail, after the kit's right rail (PsycheRail in ui/src/kit/kit-app.tsx): it has no title row, its
 * tabs are its header, on the workspace header's 48px line.
 *
 * The vanilla app keeps the host (#psyche), where it sits (docked column, floating window, phone sheet), its
 * hidden state, focus and every event. The four panels are empty hosts that dist/index.html fills and shows one
 * at a time; the composer's parts keep their IDs, and index.html writes their text, state and suggestions as
 * before. Only the tab row's selection, the Inbox count and the dock button are drawn from the model.
 */
export function PsycheRail({ model }: { model: PsycheRailModel | null }) {
  const { tab, inbox, docked, onTab } = model ?? empty;
  const dockName = docked ? "Float Psyche as a chat window" : "Dock Psyche as a side panel";
  const row = useTabOverflow(tab);
  return (
    <>
      <div className="grip" id="grip" role="separator" aria-orientation="vertical" aria-label="Resize Psyche. Arrow keys change its size." tabIndex={0} />
      <div className="grip-t" id="gripT" aria-hidden />
      <div className="grip-c" id="gripC" aria-hidden />
      <h1 className="sr">Psyche</h1>

      <Tabs
        value={tab}
        onValueChange={value => onTab(value as PsycheTab)}
        className="p-h compass-ui dark relative z-3 h-12 shrink-0 items-center gap-0 border-b border-sidebar-border pr-1.5 pl-1.5 text-sidebar-foreground data-[orientation=horizontal]:flex-row compact:pr-0.5"
      >
        <TabsList ref={row} variant="line" aria-label="Psyche panel" className={cn("p-tabs h-full! min-w-0 flex-1 justify-start gap-0 overflow-x-auto p-0 [scrollbar-width:none]", fades)}>
          {tabs.map(t => (
            <TabsTrigger key={t.tab} value={t.tab} id={t.id} aria-controls={t.panel} className={cn("p-tab", trigger)} {...tabFocus(t.tab === tab)}>
              {t.label}
              {t.tab === "needs" && inbox > 0 ? (
                <Badge id="tabNeedsN" className="h-[calc(18px*var(--fs,1))] min-w-[calc(18px*var(--fs,1))] rounded-full px-1 py-0 font-mono leading-none text-[calc(10px*var(--fs,1))] tabular-nums">{inbox}</Badge>
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>
        <WindowAction id="dockBtn" label={dockName}>
          {docked ? <PictureInPicture2 aria-hidden /> : <PanelRight aria-hidden />}
        </WindowAction>
        <WindowAction id="minBtn" label="Minimize to corner">
          <Minimize2 aria-hidden />
        </WindowAction>
        <WindowAction id="railBtn" label="Collapse to rail">
          <PanelRightClose aria-hidden className="compact:hidden" />
          <X aria-hidden className="hidden compact:block" />
        </WindowAction>
      </Tabs>

      <div className="stream" id="stream" role="tabpanel" aria-labelledby="tabChat" aria-live="polite" />
      <section className="notif" id="notif" role="tabpanel" aria-labelledby="tabNeeds" hidden />
      <section className="cast" id="castPane" role="tabpanel" aria-labelledby="tabProject" hidden />
      <section className="fams" id="fams" role="tabpanel" aria-labelledby="tabFams" hidden />

      <form className="comp compass-ui dark flex shrink-0 flex-col gap-2 p-3 text-sm" id="comp" autoComplete="off">
        <div className="comp-note" id="compNote" hidden />
        <fieldset id="replyChoices" className="reply-choices" hidden>
          <legend>Reply options</legend>
          <div />
        </fieldset>
        <span className="ctx" id="ctx" hidden />
        {/* The app's .field keeps one frame while focus is anywhere inside it; the input shows focus with its
            own underline (dist/index.html, "#comp #say"). */}
        <InputGroup className="field h-auto! flex-col! items-stretch! gap-0! rounded-lg! border-input! bg-background! p-0! [box-shadow:none]!">
          <InputGroupAddon align="block-start" id="route" className="route cursor-default border-b px-2.5 pt-1.5 pb-1.5 text-xs font-normal" hidden />
          <div className="flex min-w-0 items-center gap-2 pr-1.5 pl-3">
            <div className="say-w">
              <span className="sug" id="sug" aria-hidden>
                <i id="sugTyped" />
                <span id="sugRest" />
              </span>
              <InputGroupInput id="say" type="text" maxLength={500} aria-label="Message to Psyche" aria-describedby="sugSr" placeholder="Tell Psyche what you need" />
            </div>
            <button type="button" id="sugKey" tabIndex={-1} aria-label="Use the suggested message" hidden className="sug-key shrink-0 rounded-sm focus-visible:outline-2 focus-visible:outline-ring">
              <Kbd className="font-mono">Tab</Kbd>
            </button>
            <span className="sr" id="sugSr" />
            <InputGroupButton
              id="send"
              type="submit"
              variant="default"
              size="icon-sm"
              aria-label="Send to Psyche"
              disabled
              className="my-1 shrink-0 focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-ring compact:size-11"
            >
              <ArrowUp aria-hidden />
            </InputGroupButton>
          </div>
        </InputGroup>
      </form>
    </>
  );
}
