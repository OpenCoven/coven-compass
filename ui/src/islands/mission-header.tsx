import type { KeyboardEvent, ReactNode } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Minimize2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { tabFocus } from "@/lib/tab-focus";
import { cn } from "@/lib/utils";
import { Slot } from "./slot";

export type MissionHeaderModel = {
  /** Where the back control goes ("All missions", "Back to map", …); `results` shows it as "Results". */
  back: { label: string; results: boolean };
  /** The mission's context and title, which the page writes and focuses (#missionDetailTitle). */
  path: HTMLElement;
  /** The mission's state and its agent counts, which the page rewrites on every tick. */
  state: HTMLElement | null;
  counts: HTMLElement;
  /** Position among the missions in scope, with the neighbours' names; absent when there is only one. */
  stepper: { label: string; position: string; previous: string | null; next: string | null } | null;
  tabs: { value: string; label: string; count?: string; title?: string }[];
  view: string;
  onBack: () => void;
  onCard: () => void;
  onClose: () => void;
  onStep: (by: -1 | 1) => void;
  onView: (value: string) => void;
};

// The kit's tokens go around the controls only. The title, the state and the counts between them are the page's
// and keep the page's colours; `contents` leaves each row's layout to its own children.
const kit = "compass-ui dark contents";

// The page draws one focus outline for every control; the kit's own focus style would double it.
const plainFocus = "focus-visible:border-transparent focus-visible:ring-0";

// The header's small ghost buttons: 28px with a pointer, 44px on touch layouts, as the app's were.
const action = cn("size-7 shrink-0 text-muted-foreground hover:text-foreground compact:size-11", plainFocus);

function Action({ focus, label, title, children, className, ...props }: { focus: string; label: string; title?: string; children: ReactNode; className?: string } & React.ComponentProps<typeof Button>) {
  return (
    <Button type="button" variant="ghost" size="icon" data-focus={focus} aria-label={label} title={title ?? label} className={cn(action, className)} {...props}>
      {children}
    </Button>
  );
}

// The arrow keys, Home and End move between the tabs here; the page must not also pan the map with them.
const tabKeys = (event: KeyboardEvent) => {
  if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) event.stopPropagation();
};

/**
 * The mission inspector's header: where it came from and how to leave, the mission's activity and its neighbours,
 * and the four sections as underlined tabs. The page keeps the panel (#inspect), the title, the live counts and the
 * section (#mission-section); this draws the controls around them.
 */
export function MissionHeader({ model }: { model: MissionHeaderModel | null }) {
  if (!model) return null;
  const { back, path, state, counts, stepper, tabs, view } = model;
  return (
    <>
      <div className={cn("mission-identity", back.results && "search-return")}>
        <span className={kit}>
          {back.results ? (
            <Button type="button" variant="ghost" size="sm" data-focus="mission-back" aria-label={back.label} title={back.label} onClick={model.onBack} className={cn("h-7 shrink-0 gap-1 justify-self-start px-2 text-[calc(13px*var(--fs,1))] text-muted-foreground hover:text-foreground compact:h-11", plainFocus)}>
              <ArrowLeft aria-hidden />
              Results
            </Button>
          ) : (
            <Action focus="mission-back" label={back.label} onClick={model.onBack}>
              <ArrowLeft aria-hidden />
            </Action>
          )}
        </span>
        <Slot node={path} className="contents" />
        <span className={kit}>
          <Action focus="show-card" label="Show card" onClick={model.onCard}>
            <Minimize2 aria-hidden />
          </Action>
          <Action focus="close-details" label="Close details" onClick={model.onClose}>
            <X aria-hidden />
          </Action>
        </span>
      </div>

      <div className="mission-activity">
        <Slot node={state} className="contents" />
        <Slot node={counts} className="contents" />
        {stepper ? (
          <div className="mission-stepper compass-ui dark ml-auto flex shrink-0 items-center gap-[3px] tabular-nums" role="group" aria-label={stepper.label}>
            <Action
              focus="previous-mission"
              label="Previous mission"
              title={stepper.previous === null ? "Previous mission" : "Previous mission · " + stepper.previous}
              aria-description={stepper.previous ?? undefined}
              disabled={stepper.previous === null}
              onClick={() => model.onStep(-1)}
              className="size-6.5"
            >
              <ChevronLeft aria-hidden />
            </Action>
            <span aria-hidden className="text-center text-[calc(10px*var(--fs,1))] leading-[1.4] text-muted-foreground">{stepper.position}</span>
            <Action
              focus="next-mission"
              label="Next mission"
              title={stepper.next === null ? "Next mission" : "Next mission · " + stepper.next}
              aria-description={stepper.next ?? undefined}
              disabled={stepper.next === null}
              onClick={() => model.onStep(1)}
              className="size-6.5"
            >
              <ChevronRight aria-hidden />
            </Action>
          </div>
        ) : null}
      </div>

      <Tabs value={view} onValueChange={model.onView} className="compass-ui dark gap-0">
        <TabsList variant="line" aria-label="Mission sections" onKeyDown={tabKeys} className="i-view grid h-[33px]! w-full grid-cols-4 gap-0 border-b p-0 compact:h-[45px]!">
          {tabs.map(tab => {
            const focus = tabFocus(view === tab.value);
            return (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              id={"mission-tab-" + tab.value}
              data-focus={"mission-tab-" + tab.value}
              aria-controls="mission-section"
              aria-pressed={view === tab.value}
              title={tab.title}
              {...focus}
              // Safari does not focus a button it clicks; the selected tab holds focus in every browser, as before.
              // The press is still expected when this focus lands, so it is not taken for a stray one.
              onClick={event => {
                event.currentTarget.focus({ preventScroll: true });
                focus.onClick(event);
              }}
              className="h-full min-w-0 gap-1 rounded-none px-1 text-xs leading-[1.45] after:bg-primary group-data-[orientation=horizontal]/tabs:after:inset-x-[20%] group-data-[orientation=horizontal]/tabs:after:-bottom-px focus-visible:border-transparent focus-visible:ring-0"
            >
              {tab.label}
              {tab.count === undefined ? null : (
                <Badge variant="secondary" className="council-count h-[calc(16px*var(--fs,1))] min-w-[calc(16px*var(--fs,1))] rounded-sm px-1 py-0 text-[calc(10px*var(--fs,1))] leading-none font-normal text-muted-foreground tabular-nums">{tab.count}</Badge>
              )}
            </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>
    </>
  );
}
