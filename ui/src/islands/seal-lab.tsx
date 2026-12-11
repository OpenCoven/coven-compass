import { X } from "lucide-react";
import type { KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import { DialogClose, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { IslandDialog } from "./island-dialog";
import { Slot } from "./slot";

const VIEWS = [
  ["mission", "Mission seal"],
  ["familiar", "Familiar badge"],
] as const;
export type SealLabView = (typeof VIEWS)[number][0];

export type SealLabModel = {
  open: boolean;
  view: SealLabView;
  /** The lab itself (#cslPanel): the preview and its controls, built and kept by dist/seal-lab.js. */
  panel: HTMLElement | null;
  onView: (view: SealLabView) => void;
  onClose: () => void;
};

const closed: SealLabModel = { open: false, view: "mission", panel: null, onView: () => {}, onClose: () => {} };
// The app's dialogs mark keyboard focus with its own outline (dist/modal-surfaces.css), on island controls too.
const plainFocus = "focus-visible:border-transparent focus-visible:ring-0";

/**
 * The Seal lab's frame (#covenSealLab): the dialog, its title, the two previews as tabs, and Close. From 768px
 * up it is a centred Dialog; on phones it is a bottom Drawer.
 *
 * dist/seal-lab.js keeps the lab: which preview shows, the seal and badge drawings and every control under them.
 * It hands its panel over as a node and draws this frame from a model.
 */
export function SealLab({ model }: { model: SealLabModel | null }) {
  const m = model ?? closed;
  // Arrow keys, Home and End switch the preview in the same task as the key, as the lab's own tabs did.
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const to = { Home: 0, End: 1, ArrowLeft: m.view === "mission" ? 1 : 0, ArrowRight: m.view === "mission" ? 1 : 0 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    m.onView(VIEWS[to][0]);
    document.getElementById("csl-tab-" + VIEWS[to][0])?.focus();
  };

  return (
    <IslandDialog id="covenSealLab" open={m.open} onDismiss={m.onClose} labelledBy="cslTitle" className="csl-dialog sm:max-w-[47.5rem]" drawerClassName="csl-dialog max-h-[min(calc(100%-1rem),calc(100dvh-1rem))]">
      {shell => (
        <>
          <div className={cn("grid shrink-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-2 border-b border-white/[0.06] pr-3 pb-3 pl-6 max-[450px]:grid-cols-[minmax(0,1fr)_auto] compact:pl-4", shell === "drawer" ? "pt-1" : "pt-3")}>
            <DialogTitle id="cslTitle" className="min-w-0 text-base font-semibold tracking-[-0.01em]">Seal lab</DialogTitle>
            <Tabs value={m.view} onValueChange={value => m.onView(value as SealLabView)} className="gap-0 max-[450px]:col-span-2 max-[450px]:row-start-2">
              <TabsList aria-label="Lab preview" className="h-auto w-full min-w-[15rem] bg-black/30 p-[3px] ring-1 ring-white/[0.06]">
                {VIEWS.map(([view, label]) => (
                  <TabsTrigger key={view} value={view} id={"csl-tab-" + view} aria-controls="cslPanel" onKeyDown={onTabKey} className={cn("csl-tab h-[30px] flex-1 px-3 text-[calc(13px*var(--fs,1))] compact:h-11 font-medium text-muted-foreground data-[state=active]:bg-accent data-[state=active]:text-foreground", plainFocus)}>
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <DialogClose asChild>
              <Button variant="ghost" size="icon" aria-label="Close Seal lab" className={cn("csl-close size-8 text-muted-foreground hover:text-foreground max-[450px]:col-start-2 max-[450px]:row-start-1 compact:size-11", plainFocus)}>
                <X aria-hidden />
              </Button>
            </DialogClose>
          </div>
          <Slot node={m.panel} className="contents" />
        </>
      )}
    </IslandDialog>
  );
}
