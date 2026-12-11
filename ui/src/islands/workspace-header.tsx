import { FlaskConical, Inbox, PanelLeft, PanelRight, Square, Target } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { toggleVariants } from "@/components/ui/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type WorkspaceHeaderModel = {
  /** Pending requests in the current scope, and whether that scope is the whole Coven. */
  inbox: { count: number; coven: boolean };
  stop: {
    /** No agents to stop and nothing stopped. */
    hidden: boolean;
    stopped: boolean;
    disabled: boolean;
    project: string;
    /** The confirmation is showing. */
    open: boolean;
  };
  /** Whether the Psyche rail is showing (docked or floating). */
  psyche: { open: boolean };
  /** Stop's and the rail's behavior stays in dist/index.html; the island reports what was pressed. */
  onPsycheToggle: () => void;
  onStopPress: () => void;
  onStopCancel: () => void;
  onStopConfirm: () => void;
  onStopDismiss: () => void;
};

const idle = () => {};
const empty: WorkspaceHeaderModel = {
  inbox: { count: 0, coven: true },
  stop: { hidden: true, stopped: false, disabled: false, project: "", open: false },
  psyche: { open: false },
  onPsycheToggle: idle,
  onStopPress: idle, onStopCancel: idle, onStopConfirm: idle, onStopDismiss: idle,
};

function Tip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

// A tooltip opens on any focus, and the vanilla code hands focus back to these controls when a drawer or dialog
// closes. After a pointer that focus is not :focus-visible, so the tip stays shut (Radix skips its own handler
// when this one prevents default).
const quietFocus = (event: React.FocusEvent<HTMLElement>) => {
  if (!event.currentTarget.matches(":focus-visible")) event.preventDefault();
};

// Every control in the row has one height: 36px, and 44px where the app enlarges its touch targets.
const target = "h-9 compact:h-11";
const iconTarget = "size-9 compact:size-11";
const quiet = "text-muted-foreground hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground";

// Coven and Project are two pressed-state buttons joined like shadcn's outline ToggleGroup. They keep role
// button and aria-pressed, which the vanilla code sets, so they take the Toggle's variants rather than Radix's
// ToggleGroup (whose items are radios).
const scope = cn(
  toggleVariants({ variant: "outline" }),
  target,
  "w-[5.25em] min-w-0 rounded-none px-0 text-[calc(13px*var(--fs,1))] text-muted-foreground shadow-none first:rounded-l-md last:rounded-r-md last:border-l-0 focus-visible:z-10 aria-pressed:bg-accent aria-pressed:text-accent-foreground",
);

// Stop and Tools open in place and carry the app's shared disclosure marker (dist/disclosure.css, invariant 8).
// That stylesheet is unlayered and would otherwise replace the Button's surface, so these utilities are important.
const disclosure = cn(
  buttonVariants({ variant: "outline" }),
  target,
  "min-h-0! cursor-pointer gap-1.5! rounded-md! border-input! bg-input/30! px-3! py-0! text-[calc(13px*var(--fs,1))] hover:bg-input/50! aria-expanded:border-ring! @max-md/header:gap-1! @max-md/header:px-2! [&::-webkit-details-marker]:hidden",
);

/**
 * The workspace header: one 48px row for place, view and tools, after the kit's Header (ui/src/kit/kit-app.tsx)
 * and shadcn's sidebar-15 block. A rail toggle sits at each end beside a separator.
 *
 * The vanilla app keeps the host (#atlasHeader in #workspaceBar) and every control's ID, accessible name and
 * events: it looks the controls up by ID after mounting, adds its listeners and keeps writing their state
 * (aria-pressed, aria-expanded, aria-label, title, hidden). Those attributes are rendered here once with their
 * starting value and never change in props, so React leaves them alone. Only Inbox's count and Stop are drawn
 * from the model.
 *
 * #atlasViewSlot holds #readerDisplay (the view switcher island), which dist/reader-views.js moves to the phone
 * dock. #workspaceTools takes the vanilla .workspace-utilities panel as its second child. #atlasPsyche shows and
 * hides the Psyche rail where it docks beside the workspace; touch layouts open it from the dock instead.
 */
export function WorkspaceHeader({ model }: { model: WorkspaceHeaderModel | null }) {
  const { inbox, stop, psyche, onPsycheToggle, onStopPress, onStopCancel, onStopConfirm, onStopDismiss } = model ?? empty;
  const stopName = stop.stopped ? `Stopped. Resume ${stop.project}` : `Stop every agent in ${stop.project}`;
  return (
    <div className="compass-ui dark @container/header flex h-full w-full min-w-0 items-center gap-2 px-3 compact:gap-1 compact:px-0.5">
      <Tip label="Browse Projects">
        <Button
          id="atlasBrowse"
          variant="ghost"
          size="icon"
          data-rail-toggle="left"
          aria-label="Browse Projects"
          aria-expanded="false"
          aria-controls="atlasSidebar"
          onFocus={quietFocus}
          className={cn(iconTarget, quiet)}
        >
          <PanelLeft aria-hidden />
        </Button>
      </Tip>
      <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4 compact:mr-0" />

      <div className={cn("atlas-brand grid shrink-0 place-items-center", iconTarget)} title="Compass">
        <img src="icons/compass.png" alt="Compass" width={28} height={28} className="size-7" />
      </div>
      <nav className="atlas-nav flex shrink-0" aria-label="Workspace scope">
        <button type="button" id="atlasOverview" aria-pressed="false" className={scope}>Coven</button>
        <button type="button" id="atlasProject" aria-pressed="false" className={scope}>Project</button>
      </nav>
      <div id="atlasViewSlot" className="flex shrink-0 empty:hidden" />

      <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1 @5xl/header:gap-2 @max-md/header:shrink">
        <div className="atlas-actions flex shrink-0 items-center gap-1">
          <Tip label="Missions">
            <Button id="atlasMissions" variant="ghost" aria-expanded="false" aria-controls="atlasMissionBrowser" onFocus={quietFocus} className={cn(target, quiet, "w-9 px-0 text-[calc(13px*var(--fs,1))] @5xl/header:w-auto @5xl/header:px-3 compact:w-11")}>
              <Target aria-hidden />
              <span className="hidden @5xl/header:inline">Missions</span>
            </Button>
          </Tip>
          <Tip label="Seal lab">
            <Button id="atlasLab" variant="ghost" aria-label="Open the seal lab" aria-haspopup="dialog" onFocus={quietFocus} className={cn(target, quiet, "w-9 px-0 text-[calc(13px*var(--fs,1))] @5xl/header:w-auto @5xl/header:px-3 compact:w-11")}>
              <FlaskConical aria-hidden />
              <span className="hidden @5xl/header:inline">Seal lab</span>
            </Button>
          </Tip>
        </div>

        <Button id="needBtn" variant="ghost" aria-pressed="false" aria-controls="notif" hidden className={cn(target, "px-2.5 text-[calc(13px*var(--fs,1))] text-muted-foreground hover:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground")}>
          <Inbox aria-hidden />
          <span className="hidden @5xl/header:inline">Inbox</span>
          {inbox.count || inbox.coven ? <Badge variant="secondary" className="h-5 min-w-5 px-1 font-mono text-[calc(11px*var(--fs,1))] tabular-nums">{inbox.count}</Badge> : null}
        </Button>

        <Popover open={stop.open && !stop.hidden} onOpenChange={open => { if (!open) onStopDismiss(); }}>
          <PopoverTrigger asChild>
            <button
              type="button"
              id="stopBtn"
              hidden={stop.hidden}
              disabled={stop.disabled}
              aria-label={stopName}
              title={stopName}
              // Stopped, the button resumes at once and is no longer a disclosure.
              aria-haspopup={stop.stopped ? undefined : "dialog"}
              aria-expanded={stop.stopped ? undefined : stop.open}
              aria-controls={stop.stopped ? undefined : "stopPop"}
              data-stopped={stop.stopped}
              onClick={event => { event.preventDefault(); onStopPress(); }}
              className={cn("disclosure-control group/stop", disclosure, "coven-scope:hidden! data-[stopped=true]:border-transparent! data-[stopped=true]:bg-attention! data-[stopped=true]:text-background! @max-md/header:min-w-0! @max-md/header:shrink! @max-md/header:data-[stopped=true]:px-1!")}
            >
              <Square aria-hidden className="size-2.5! fill-current @max-md/header:group-data-[stopped=true]/stop:hidden" />
              <span id="stopTxt" className="truncate">{stop.stopped ? "Stopped · Resume" : "Stop"}</span>
            </button>
          </PopoverTrigger>
          <PopoverContent
            id="stopPop"
            aria-label="Stop this project"
            align="end"
            sideOffset={8}
            collisionPadding={8}
            className="flex w-[min(20rem,calc(100vw-1rem))] flex-col gap-3 rounded-lg"
            onOpenAutoFocus={event => { event.preventDefault(); document.getElementById("stopYes")?.focus(); }}
          >
            <PopoverHeader>
              <PopoverTitle className="flex items-center gap-2">
                <Square aria-hidden className="size-2.5 shrink-0 fill-current text-warning" />
                Stop this project
                <span id="stopName" className="ml-auto truncate font-mono text-xs font-normal text-muted-foreground">{stop.project}</span>
              </PopoverTitle>
              <PopoverDescription>Every agent here stops at once and stays stopped until you resume. This does not go through Psyche.</PopoverDescription>
            </PopoverHeader>
            <div className="flex justify-end gap-2">
              <Button id="stopNo" variant="outline" size="sm" className="compact:h-11" onClick={onStopCancel}>Cancel</Button>
              <Button id="stopYes" size="sm" className="compact:h-11" onClick={onStopConfirm}>Stop project</Button>
            </div>
          </PopoverContent>
        </Popover>

        <details id="workspaceTools" className="workspace-tools shrink-0 coven-scope:hidden!">
          <summary title="Project tools" aria-label="Project tools" className={disclosure}>Tools</summary>
        </details>

        <Separator orientation="vertical" className="ml-1 data-[orientation=vertical]:h-4 compact:hidden" />
        <Tip label="Toggle Psyche">
          <Button
            id="atlasPsyche"
            variant="ghost"
            size="icon"
            data-rail-toggle="right"
            aria-label="Toggle Psyche"
            aria-expanded={psyche.open}
            aria-controls="psyche"
            onClick={onPsycheToggle}
            onFocus={quietFocus}
            className={cn(iconTarget, quiet, "compact:hidden")}
          >
            <PanelRight aria-hidden />
          </Button>
        </Tip>
      </div>
    </div>
  );
}
