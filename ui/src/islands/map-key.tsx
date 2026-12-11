import { X } from "lucide-react";
import { useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Card } from "@/components/ui/card";
import { DialogClose, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { IslandDialog } from "./island-dialog";

const TOPICS = [
  ["map", "Map"],
  ["teams", "Teams"],
  ["seals", "Seals"],
  ["signals", "Signals"],
  ["controls", "Controls"],
] as const;
export type MapKeyTopic = (typeof TOPICS)[number][0];

export type MapKeyModel = {
  open: boolean;
  topic: MapKeyTopic;
  /** The key icon of the button that opens this dialog. */
  icon: string;
  /** A sample mission seal, drawn by the app (sealSvg() in dist/index.html). */
  seal: string;
  familiars: { name: string; roles: string; hue: string; avatar: string }[];
  /** One sample seal per mission state, with its name and what it means. */
  states: { seal: string; name: string; note: string }[];
  smaller: { label: string; disabled: boolean };
  larger: { label: string; disabled: boolean };
  onTopic: (topic: MapKeyTopic) => void;
  onSmaller: () => void;
  onLarger: () => void;
  onClose: () => void;
};

const closed: MapKeyModel = {
  open: false, topic: "map", icon: "", seal: "", familiars: [], states: [],
  smaller: { label: "Smaller text", disabled: false }, larger: { label: "Larger text", disabled: false },
  onTopic: () => {}, onSmaller: () => {}, onLarger: () => {}, onClose: () => {},
};

// Depth comes from surfaces, as in the kit: a raised card on the dialog, a darker footer.
const raised = "gap-0 rounded-xl border-0 bg-card py-0 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.05),0_1px_2px_0_rgb(0_0_0/0.3)] ring-1 ring-white/[0.06]";
// The app's dialogs mark keyboard focus with its own outline (dist/modal-surfaces.css), on island controls too.
const plainFocus = "focus-visible:border-transparent focus-visible:ring-0";
const line = { fill: "none", stroke: "var(--primary)", strokeWidth: 1.4, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** A drawing the app made (a seal, a familiar's avatar, an icon). */
function Drawn({ svg, className }: { svg: string; className?: string }) {
  return <span aria-hidden className={cn("inline-flex shrink-0 items-center justify-center", className)} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** One symbol and what it means. QA finds entries by .kz-r and .kz-k. */
function Entry({ mark, title, children, card }: { mark: ReactNode; title: string; children: ReactNode; card?: boolean }) {
  const symbol = (
    <span aria-hidden className={cn("flex h-9 w-9 shrink-0 items-center justify-center gap-[3px] text-muted-foreground [&_svg]:max-w-full [&_svg]:overflow-visible", card ? "text-primary [&_svg]:h-8 [&_svg]:w-auto" : "[&_svg]:h-6 [&_svg]:w-auto")}>
      {mark}
    </span>
  );
  const text = (
    <div className="min-w-0">
      <b className="block font-medium text-foreground">{title}</b>
      <p className="mt-0.5 text-[0.94em] leading-normal text-muted-foreground">{children}</p>
    </div>
  );
  return card ? (
    <Card className={cn(raised, "kz-r flex-row items-start gap-3 p-3.5 sm:flex-col sm:gap-2")}>
      {symbol}
      {text}
    </Card>
  ) : (
    <div className="kz-r flex items-center gap-3 py-2">
      {symbol}
      {text}
    </div>
  );
}

function Shortcut({ keys, children }: { keys: string[]; children: ReactNode }) {
  return (
    <div className="kz-k flex min-h-10 items-center gap-1 border-b border-white/[0.05] py-1.5 text-muted-foreground">
      {keys.map(key => (
        <Kbd key={key} className="h-[22px] min-w-[22px] rounded-[5px] bg-white/[0.06] px-1.5 font-mono text-[calc(11px*var(--fs,1))] text-foreground ring-1 ring-white/[0.08] ring-inset">
          {key}
        </Kbd>
      ))}
      <span className="ml-auto text-right">{children}</span>
    </div>
  );
}

/**
 * The Map key (#mapKey): what the map's symbols mean, one topic per tab, and the text size setting.
 *
 * dist/index.html keeps when it opens and closes, which topic shows, where focus goes and the drawings that
 * depend on the simulation (the sample seals and the familiars). It draws this from a model.
 */
export function MapKey({ model }: { model: MapKeyModel | null }) {
  const m = model ?? closed;
  const reader = useRef<HTMLDivElement>(null);
  // A topic starts at its top.
  useLayoutEffect(() => {
    if (reader.current) reader.current.scrollTop = 0;
  }, [m.topic, m.open]);

  // Arrow keys, Home and End choose a topic in the same task as the key, as the app's own tabs do.
  const onTabKey = (index: number) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const to = { Home: 0, End: TOPICS.length - 1, ArrowLeft: (index + TOPICS.length - 1) % TOPICS.length, ArrowRight: (index + 1) % TOPICS.length }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    m.onTopic(TOPICS[to][0]);
    document.getElementById("key-tab-" + TOPICS[to][0])?.focus();
  };
  const panel = (topic: MapKeyTopic) => ({
    value: topic,
    id: "key-panel-" + topic,
    "aria-labelledby": "key-tab-" + topic,
    className: "px-6 py-5 outline-none compact:px-4",
  });
  const heading = "mb-3.5 text-[1.15em] font-semibold tracking-[-0.01em]";

  return (
    <IslandDialog id="mapKey" open={m.open} onDismiss={m.onClose} labelledBy="keyTitle" className="h-[min(30rem,calc(100%-2rem),calc(100dvh-2rem))] sm:max-w-[38rem]" drawerClassName="h-[36rem]">
      {shell => (
        <>
          <div className={cn("flex shrink-0 items-center gap-2.5 pr-3 pb-2 pl-6 compact:pl-4", shell === "drawer" ? "pt-1" : "pt-4")}>
            <Drawn svg={m.icon} className="size-4 text-primary [&_svg]:size-full" />
            <DialogTitle id="keyTitle" className="min-w-0 flex-1 text-base font-semibold tracking-[-0.01em]">Map key</DialogTitle>
            <DialogClose asChild>
              <Button id="keyX" variant="ghost" size="icon" aria-label="Close" className={cn("size-8 text-muted-foreground hover:text-foreground compact:size-11", plainFocus)}>
                <X aria-hidden />
              </Button>
            </DialogClose>
          </div>
          <Tabs value={m.topic} onValueChange={value => m.onTopic(value as MapKeyTopic)} className="min-h-0 flex-1 gap-0">
            <TabsList variant="line" aria-label="Map key topics" className="grid h-11! w-full shrink-0 grid-cols-5 gap-0 border-b border-white/[0.06] px-4 py-0 compact:px-1">
              {TOPICS.map(([topic, label], index) => (
                <TabsTrigger
                  key={topic}
                  value={topic}
                  id={"key-tab-" + topic}
                  aria-controls={"key-panel-" + topic}
                  onKeyDown={onTabKey(index)}
                  className={cn("h-11 min-w-0 rounded-none px-0.5 text-[calc(13px*var(--fs,1))] font-medium text-muted-foreground after:bottom-0! after:bg-primary data-[state=active]:text-foreground data-[state=active]:after:opacity-100", plainFocus)}
                >
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
            <div ref={reader} className="key-reader scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain text-[calc(13px*var(--fs,1))] [scrollbar-gutter:stable]">
              <TabsContent {...panel("map")}>
                <h3 className={heading}>Map symbols</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Entry card title="Project" mark={<svg viewBox="0 0 20 20"><path {...line} d="M5 3h10l2 2v10l-2 2H5l-2-2V5Z" /><path d="m10 7 3 3-3 3-3-3z" fill="currentColor" /></svg>}>
                    Open the outline to explore a project. At small scales, a diamond marks its position. Choose View evidence for mission and agent counts.
                  </Entry>
                  <Entry
                    card
                    title="Psyche"
                    mark={
                      <svg viewBox="-9 -9 18 18">
                        <circle r="8" fill="none" stroke="currentColor" strokeOpacity=".45" />
                        <circle r="6.5" fill="none" stroke="currentColor" strokeDasharray="26 15" />
                        <use href="#crown" x="-5.4" y="-5.1" width="10.8" height="10.2" fill="currentColor" />
                      </svg>
                    }
                  >
                    Open the crown to chat. The inner band tracks working agents. The outer band tracks missions waiting for you.
                  </Entry>
                  <Entry card title="Mission" mark={<Drawn svg={m.seal} className="contents" />}>
                    Select a seal to see its team. The cog button shows the task count and opens the list.
                  </Entry>
                  <Entry card title="Decision" mark={<svg viewBox="0 0 18 18"><rect x="3" y="3" width="12" height="12" rx="1" fill="none" stroke="var(--attention)" /><path d="M9 6v6" stroke="var(--attention)" /></svg>}>
                    Open the numbered gate to review requests waiting for you.
                  </Entry>
                </div>
              </TabsContent>

              <TabsContent {...panel("teams")}>
                <h3 className={heading}>Familiars and agents</h3>
                <div className="mb-2.5 grid grid-cols-2 gap-2 max-[360px]:grid-cols-1">
                  {m.familiars.map(familiar => (
                    <Card key={familiar.name} className={cn(raised, "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5 px-3 py-2")} style={{ "--hue": familiar.hue } as CSSProperties}>
                      <Drawn svg={familiar.avatar} className="row-span-2 size-6 [&_svg]:size-full" />
                      <b className="font-medium text-(--hue)">{familiar.name}</b>
                      <span className="text-[0.88em] text-muted-foreground [overflow-wrap:anywhere]">{familiar.roles}</span>
                    </Card>
                  ))}
                </div>
                <Entry title="Familiar color" mark={m.familiars.map(familiar => <i key={familiar.name} className="size-2 rounded-full" style={{ background: familiar.hue }} />)}>
                  The inner arc shows target progress. The outer rim is solid while working, dotted when idle, dashed coral when blocked, and paired pale marks when a request needs you. Select its tinted group to center its agents. Area shows each task’s share of the agents. When its name will not fit, × and a number show its agent count.
                </Entry>
                <Entry title="Agent and assignment" mark={<svg viewBox="-1.2 -1.2 2.4 2.4"><circle r=".96" fill="var(--fam-astra)" /><rect x="-.28" y="-.28" width=".56" height=".56" fill="var(--card)" /></svg>}>
                  Each dot is an agent. A square center marks a task assignment. Working agents are filled. Idle agents are hollow.
                </Entry>
                <Entry title="Shared task" mark={<svg viewBox="0 0 14 14"><circle cx="7" cy="7" r="4.5" fill="var(--fam-astra)" stroke="var(--fam-astra)" strokeWidth="1.2" strokeLinejoin="round" /><circle cx="7" cy="7" r="2" fill="var(--fam-cody)" /></svg>}>
                  A second hub color identifies a co-leading familiar. A dashed spot reserves a waiting agent’s place.
                </Entry>
              </TabsContent>

              <TabsContent {...panel("seals")}>
                <h3 className={heading}>Mission seals</h3>
                <Entry title="Council slices" mark={<svg viewBox="-11 -11 22 22"><circle r="8" fill="var(--fam-cody)" opacity=".55" /><path d="M0 -8a8 8 0 0 1 8 8" fill="none" stroke="var(--fam-cody)" strokeWidth="3" /></svg>}>
                  Each slice shows a familiar’s share of the agents. Its bright outer arc shows progress on that familiar’s targets.
                </Entry>
                <Entry title="Mission state" mark={<svg viewBox="-11 -11 22 22"><circle r="9" fill="none" stroke="var(--primary)" strokeDasharray="2 2" /></svg>}>
                  The name sits beside the seal. Its outline shows the mission state.
                </Entry>
                <div className="my-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {m.states.map(state => (
                    <Card key={state.name} className={cn(raised, "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1 px-2.5 py-2")}>
                      <Drawn svg={state.seal} />
                      <b className="text-[0.94em] font-medium">{state.name}</b>
                      <span className="col-span-2 text-[0.84em] leading-snug text-muted-foreground">{state.note}</span>
                    </Card>
                  ))}
                </div>
                <Entry title="Resource limit" mark={<svg viewBox="-11 -11 22 22"><circle r="9" fill="none" stroke="var(--border-strong)" /><path d="M0,-9A9,9 0 1 1 -8.6,2.8" fill="none" stroke="var(--warn)" strokeWidth="2" /></svg>}>
                  A coral arc marks a limit at or above 85% of time, tokens or budget.
                </Entry>
              </TabsContent>

              <TabsContent {...panel("signals")}>
                <h3 className={heading}>Connections and messages</h3>
                <Entry title="Project connection" mark={<svg viewBox="0 0 26 14"><path d="M2 7h22" stroke="var(--muted-foreground)" strokeWidth="1.3" /></svg>}>
                  Psyche coordinates this Project. Filter by familiar to highlight its missions.
                </Entry>
                <Entry title="Dormant connection" mark={<svg viewBox="0 0 26 14"><path d="M2 7h22" stroke="var(--muted-foreground)" strokeWidth="1.3" strokeDasharray="2 4" /></svg>}>
                  No agents are assigned to this Project.
                </Entry>
                <Entry title="Message in transit" mark={<svg viewBox="0 0 26 14"><path {...line} opacity=".35" d="M2 7h14" strokeDasharray="1.5 3" /><circle cx="20" cy="7" r="2.6" fill="var(--primary)" /></svg>}>
                  Lavender goes out from Psyche. Familiar colors come back. White marks a request for you.
                </Entry>
              </TabsContent>

              <TabsContent {...panel("controls")}>
                <h3 className={heading}>Keyboard and text size</h3>
                <Shortcut keys={["←", "↑", "↓", "→"]}>Move between map items</Shortcut>
                <Shortcut keys={["Enter"]}>Open the focused item</Shortcut>
                <Shortcut keys={["+", "−"]}>Zoom</Shortcut>
                <Shortcut keys={["0"]}>Reset the view</Shortcut>
                <Shortcut keys={["Tab"]}>Take Psyche’s suggested message</Shortcut>
                <Shortcut keys={["Esc"]}>Close, or step back out</Shortcut>
                <div className="flex items-center justify-between gap-3 pt-3 text-muted-foreground">
                  <span>Text size</span>
                  <ButtonGroup aria-label="Text size">
                    <Button id="fsDown" variant="outline" size="sm" aria-label={m.smaller.label} disabled={m.smaller.disabled} onClick={m.onSmaller} className={cn("w-10 bg-transparent text-xs compact:h-11 compact:w-11", plainFocus)}>
                      A
                    </Button>
                    <Button id="fsUp" variant="outline" size="sm" aria-label={m.larger.label} disabled={m.larger.disabled} onClick={m.onLarger} className={cn("w-10 bg-transparent text-base compact:h-11 compact:w-11", plainFocus)}>
                      A
                    </Button>
                  </ButtonGroup>
                </div>
              </TabsContent>
            </div>
          </Tabs>
          <p className="key-context shrink-0 border-t border-white/[0.06] bg-black/25 px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-xs text-muted-foreground compact:px-4">Local simulation · Chat and decisions affect sample data only.</p>
        </>
      )}
    </IslandDialog>
  );
}
