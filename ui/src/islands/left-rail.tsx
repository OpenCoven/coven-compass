import { Castle, ChevronLeft, Info, LayoutGrid, PanelLeftClose, Plus, ScanSearch, Search, X } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarInput,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

/*
 * The left rail, after the kit's ProjectsSidebar (ui/src/kit/kit-app.tsx) and shadcn's sidebar-15 block. The app
 * has two panels for it: the Project directory (#atlasSidebar) and the mission browser (#atlasMissionBrowser).
 *
 * The vanilla app (dist/atlas-ui.js) keeps both hosts: their IDs, hidden state, where they sit, the phone sheet
 * (dist/mobile-ui.js), focus, keys and every event. After mounting it looks the controls up by ID, adds its
 * listeners and keeps writing the text and state of the fixed parts (titles, counts, hidden, disabled,
 * aria-pressed). Those are rendered here once and never change in props, so React leaves them alone. Only the
 * lists are drawn from a model: Project rows, mission search results, mission rows and the Project filter.
 *
 * Each island's root is display: contents, so its sections are the host's own flex children and the host's
 * layout rules in dist/atlas.css (scrolling, the phone sheet, short viewports) apply to them directly.
 */

export type ProjectRow = {
  key: string;
  /** Filtered out by the search. */
  hidden: boolean;
  active: boolean;
  /** "4 missions · 74 agents", or "No missions yet". */
  meta: string;
  /** "3 requests", "Dormant" or "". */
  state: string;
  stateKind: "attention" | "active" | "dormant";
  /** Mission names shown under the Project, e.g. "Review readiness · Source survey · +2". */
  summary: string;
  /** The row's accessible name and tooltip. */
  label: string;
};
export type MissionResult = { project: string; id: string; name: string };
export type ProjectsRailModel = { projects: ProjectRow[]; results: MissionResult[] };

export type MissionRow = {
  project: string;
  id: string;
  name: string;
  hidden: boolean;
  state: string;
  stateLabel: string;
  /** The state badge gives way to the pending count. */
  stateHidden: boolean;
  current: boolean;
  label: string;
  /** The Project line is dropped while one Project is chosen. */
  projectHidden: boolean;
  stats: string;
  pending: string;
  preview: string;
  /** The mission's seal, drawn by the app. */
  seal: string;
};
export type MissionsRailModel = { missions: MissionRow[]; projects: string[] };

const noProjects: ProjectsRailModel = { projects: [], results: [] };
const noMissions: MissionsRailModel = { missions: [], projects: [] };

// The rail's surface and type. The provider's wrapper would be a full-height flex box; here it is transparent
// to layout and only carries the tokens and the sidebar context. The app owns the ⌘B shortcut.
function Rail({ children }: { children: ReactNode }) {
  return (
    <SidebarProvider keyboardShortcut={false} className="compass-ui dark contents min-h-0 text-sm text-sidebar-foreground">
      {children}
    </SidebarProvider>
  );
}

// Targets are 32px with a pointer and 44px where the app enlarges them for touch.
const iconTarget = "size-8 shrink-0 text-muted-foreground hover:text-foreground compact:size-11";
const rowTarget = "h-auto min-h-8 compact:min-h-11";
const header = "atlas-drawer-heading h-12 shrink-0 flex-row items-center gap-1 border-b border-sidebar-border px-2 py-0 short:h-11";
const title = "truncate text-sm font-medium text-foreground";
// A row of several lines: the menu button's single-line truncation is lifted from its text column.
const row = cn(rowTarget, "items-start gap-2.5 py-2 [&>span:last-child]:overflow-visible! [&>span:last-child]:whitespace-normal!");

// A rail closes towards its edge; the touch sheet it becomes closes with a cross.
function CloseMark() {
  return (
    <>
      <PanelLeftClose aria-hidden className="compact:hidden" />
      <X aria-hidden className="hidden compact:block" />
    </>
  );
}

/** A mission name whose words never break in the middle: the app's .mission-word, as setMissionName() writes it. */
function MissionName({ name, className, as: Tag = "span" }: { name: string; className?: string; as?: "span" | "b" }) {
  return (
    <Tag className={className} title={name}>
      {name.split(/(\s+)/u).map((part, index) => (/\S/u.test(part) ? <span key={index} className="mission-word">{part}</span> : part))}
    </Tag>
  );
}

/** Contents of #atlasSidebar: the Project directory, its search, the sample-layout page and the rail's footer. */
export function ProjectsRail({ model }: { model: ProjectsRailModel | null }) {
  const { projects, results } = model ?? noProjects;
  return (
    <Rail>
      <SidebarHeader className={header}>
        <Button id="atlasLayoutBack" variant="ghost" size="icon" hidden aria-label="Back to projects" className={iconTarget}>
          <ChevronLeft aria-hidden />
        </Button>
        <div className="atlas-directory-title flex min-w-0 flex-1 items-center gap-2 px-1.5">
          <h2 id="atlasProjectsTitle" className={title}>Projects</h2>
          <Badge id="atlasProjectBadge" variant="secondary" aria-hidden className="atlas-project-count-badge h-5 min-w-5 px-1 font-mono text-[calc(11px*var(--fs,1))] tabular-nums" />
        </div>
        <Button id="atlasBrowseClose" variant="ghost" size="icon" aria-label="Close the Project browser" className={iconTarget}>
          <CloseMark />
        </Button>
      </SidebarHeader>
      <p id="atlasProjectCount" role="status" />

      <div id="atlasProjectDirectory" className="atlas-directory flex min-h-0 flex-1 flex-col">
        <SidebarGroup className="shrink-0 pb-0 short:pt-1">
          <div className="atlas-project-search relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
            <SidebarInput id="atlasProjectSearch" type="search" aria-label="Search projects or missions" placeholder="Search projects or missions" autoComplete="off" className="px-8 compact:h-11 [&::-webkit-search-cancel-button]:hidden" />
            <Button id="atlasProjectClear" variant="ghost" size="icon" hidden aria-label="Clear search" className="absolute top-1/2 right-0.5 size-7 -translate-y-1/2 text-muted-foreground hover:text-foreground compact:right-0 compact:size-11">
              <X aria-hidden />
            </Button>
          </div>
        </SidebarGroup>
        <SidebarContent className="atlas-directory-results gap-0 [scrollbar-width:thin]">
          <SidebarGroup>
            <p id="atlasProjectEmpty" hidden className="atlas-empty-result px-2 py-3 text-xs leading-relaxed text-muted-foreground">No matching Projects or missions. Try another name.</p>
            <SidebarMenu id="atlasProjects">
              {projects.map(project => (
                <SidebarMenuItem key={"project " + project.key} hidden={project.hidden}>
                  <SidebarMenuButton
                    className={cn("atlas-project", row)}
                    data-project={project.key}
                    isActive={project.active}
                    aria-current={project.active ? "true" : "false"}
                    aria-label={project.label}
                    title={project.label}
                    hidden={project.hidden}
                  >
                    <span className={cn("atlas-project-icon mt-0.5 shrink-0", project.active ? "text-primary" : "text-muted-foreground")}>
                      <Castle aria-hidden className="size-4" />
                    </span>
                    <span className="atlas-project-copy grid min-w-0 flex-1 gap-0.5">
                      <b className={cn("font-medium [overflow-wrap:anywhere]", project.state && "pr-[4.75rem]", project.stateKind === "dormant" && "text-muted-foreground")}>{project.key}</b>
                      <span className="text-xs text-muted-foreground">{project.meta}</span>
                      <span className="atlas-project-preview-names text-xs text-subtle [overflow-wrap:anywhere]" hidden={!project.summary}><MissionName name={project.summary} /></span>
                    </span>
                  </SidebarMenuButton>
                  {project.state ? (
                    <SidebarMenuBadge data-state={project.stateKind} className={cn("atlas-project-state top-2 right-2 text-[calc(11px*var(--fs,1))]", project.stateKind === "attention" ? "bg-primary-soft text-primary" : "font-normal text-subtle")}>
                      {project.state}
                    </SidebarMenuBadge>
                  ) : null}
                </SidebarMenuItem>
              ))}
              {results.map(mission => (
                <SidebarMenuItem key={"mission " + mission.project + " " + mission.id}>
                  <SidebarMenuButton className={cn("atlas-project atlas-search-mission", row, "flex-col items-stretch gap-0.5 pl-[2.125rem]")} data-project={mission.project} data-mission={mission.id}>
                    <MissionName as="b" name={mission.name} className="atlas-search-title font-medium [overflow-wrap:anywhere]" />
                    <span className="atlas-search-parent text-xs text-muted-foreground">{"Mission · " + mission.project}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
            {/* After the list, as in the kit, and outside it: the arrow keys walk Projects and missions only. */}
            <SidebarMenu className="mt-1">
              <SidebarMenuItem>
                <SidebarMenuButton id="atlasNewProject" className={cn(rowTarget, "text-sidebar-foreground/70")}>
                  <Plus aria-hidden />
                  <span>New project</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
      </div>

      <section id="atlasLayoutPage" hidden className="atlas-layout-simulation flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 [scrollbar-width:thin]">
        <div id="atlasLayoutFacts" className="atlas-layout-facts flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <strong id="atlasLayoutSize" className="font-medium text-foreground" />
          <span id="atlasSampleCount" className="font-mono text-xs text-primary" />
        </div>
        <p className="atlas-layout-help text-xs leading-relaxed text-muted-foreground">Preview a larger Coven with temporary sample projects.</p>
        <h3 id="atlasPresetLabel" className="text-xs font-medium text-muted-foreground">Preview size</h3>
        <div id="atlasLayoutPresets" role="group" aria-labelledby="atlasPresetLabel" className="atlas-layout-presets grid grid-cols-5 gap-1.5">
          {[8, 16, 32, 64, 128].map(total => (
            <Button key={total} variant="outline" size="sm" data-total={total} aria-label={"Simulate a Coven with " + total + " Projects"} className="min-w-0 px-0 font-mono tabular-nums aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-primary compact:h-11">
              {total}
            </Button>
          ))}
        </div>
        <form id="atlasLayoutCustom" className="atlas-layout-custom grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-2 gap-y-1.5">
          <label htmlFor="atlasCustomCount" className="col-span-2 text-xs font-medium text-muted-foreground">Custom total</label>
          <Input id="atlasCustomCount" type="number" min={1} step={1} required aria-describedby="atlasCountMinimum" className="h-8 min-w-0 bg-background shadow-none compact:h-11" />
          <Button type="submit" variant="outline" size="sm" className="compact:h-11">Set total</Button>
          <small id="atlasCountMinimum" className="col-span-2 text-xs text-subtle" />
        </form>
        <Button id="atlasResetLayout" variant="ghost" size="sm" className="self-start px-2 text-muted-foreground hover:text-foreground compact:h-11">Remove extra samples</Button>
        <p id="atlasLayoutStatus" role="status" className="text-xs leading-relaxed text-muted-foreground empty:hidden" />
      </section>

      <SidebarFooter id="atlasProjectTools" className="atlas-project-tools shrink-0 border-t border-sidebar-border short:py-1">
        <SidebarMenu className="short:flex-row short:flex-wrap">
          <SidebarMenuItem>
            <SidebarMenuButton id="atlasOpenCapture" aria-haspopup="dialog" className={rowTarget}>
              <ScanSearch aria-hidden />
              <span>Open Project capture</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton id="atlasOpenLayout" aria-controls="atlasLayoutPage" className={rowTarget}>
              <LayoutGrid aria-hidden />
              <span>Sample layout</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton id="atlasLegend" className={rowTarget}>
              <Info aria-hidden />
              <span>Map key</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Rail>
  );
}

const states = [["", "All states"], ["requests", "Pending requests"], ["needsYou", "Needs you"], ["active", "Active"], ["planned", "Planned"], ["stalled", "Stalled"], ["sealed", "Sealed"], ["broken", "Broken"]];
const filter = "grid min-w-0 gap-1 text-xs font-medium text-muted-foreground [&>[data-slot=native-select-wrapper]]:w-full";
const select = "h-8 bg-background text-foreground shadow-none compact:h-11 compact:text-base";
// A mission's state: a quiet outline, raised when it needs the user, dashed when stalled or broken, doubled when sealed.
const stateBadge = "atlas-mission-meta shrink-0 rounded-sm border border-border px-1.5 py-px text-[calc(11px*var(--fs,1))] leading-snug font-normal text-muted-foreground group-data-[state=needsYou]/row:border-primary/40 group-data-[state=needsYou]/row:bg-primary-soft group-data-[state=needsYou]/row:text-foreground group-data-[state=stalled]/row:border-dashed group-data-[state=stalled]/row:text-foreground group-data-[state=broken]/row:border-dashed group-data-[state=broken]/row:border-warning group-data-[state=broken]/row:text-foreground group-data-[state=sealed]/row:border-[3px] group-data-[state=sealed]/row:border-double";

/** Contents of #atlasMissionBrowser: mission search, its two filters, the count and the matching missions. */
export function MissionsRail({ model }: { model: MissionsRailModel | null }) {
  const { missions, projects } = model ?? noMissions;
  return (
    <Rail>
      <SidebarHeader className={header}>
        <h2 id="atlasMissionsTitle" className={cn(title, "min-w-0 flex-1 px-1.5")}>Missions</h2>
        <Button id="atlasMissionCreate" variant="ghost" size="sm" aria-describedby="atlasMissionCreateHint" className="shrink-0 gap-1.5 px-2 text-muted-foreground hover:text-foreground compact:h-11">
          <Plus aria-hidden />
          New mission
        </Button>
        <Button id="atlasMissionClose" variant="ghost" size="icon" aria-label="Close the mission browser" className={iconTarget}>
          <CloseMark />
        </Button>
      </SidebarHeader>

      <SidebarGroup className="atlas-mission-tools grid shrink-0 grid-cols-2 gap-2 pb-1">
        <div className="atlas-mission-search relative col-span-2">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
          <SidebarInput id="atlasMissionSearch" type="search" aria-label="Find a mission" placeholder="Search missions" title="Search by mission, Project, familiar, state or request" autoComplete="off" className="pl-8 compact:h-11" />
        </div>
        <div className={filter}>
          <label htmlFor="atlasMissionProject">Project</label>
          <NativeSelect id="atlasMissionProject" size="sm" className={select}>
            <NativeSelectOption value="">All Projects</NativeSelectOption>
            {projects.map(key => <NativeSelectOption key={key} value={key}>{key}</NativeSelectOption>)}
          </NativeSelect>
        </div>
        <div className={filter}>
          <label htmlFor="atlasMissionState">State</label>
          <NativeSelect id="atlasMissionState" size="sm" className={select}>
            {states.map(([value, label]) => <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>)}
          </NativeSelect>
        </div>
      </SidebarGroup>
      <p id="atlasMissionCreateHint" role="status" hidden className="atlas-mission-create-hint shrink-0 px-4 text-xs leading-relaxed text-muted-foreground" />
      <div className="atlas-result-summary flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-x-2 px-4">
        <p id="atlasMissionCount" role="status" aria-live="polite" className="text-xs text-muted-foreground" />
        <Button id="atlasMissionReset" variant="ghost" size="sm" className="-mr-2 h-7 px-2 text-xs text-primary hover:text-primary compact:h-11">Clear filters</Button>
      </div>
      <p id="atlasMissionEmpty" hidden className="atlas-mission-empty shrink-0 px-4 py-3 text-xs leading-relaxed text-muted-foreground" />

      <SidebarMenu id="atlasMissionList" role="group" aria-label="Matching missions" className="min-h-0 flex-1 flex-nowrap overflow-y-auto overscroll-contain p-2 [scroll-padding-block:6px] [scrollbar-width:thin]">
        {missions.map(mission => (
          <SidebarMenuItem key={mission.project + " " + mission.id} role="presentation" hidden={mission.hidden} className="shrink-0">
            <SidebarMenuButton
              className={cn("atlas-mission-row group/row", row, "gap-3 compact:min-h-16")}
              data-project={mission.project}
              data-mission={mission.id}
              data-state={mission.state}
              aria-current={mission.current ? "true" : "false"}
              aria-label={mission.label}
              hidden={mission.hidden}
            >
              <span className="atlas-mission-seal mt-0.5 shrink-0" aria-hidden dangerouslySetInnerHTML={{ __html: mission.seal }} />
              <span className="atlas-mission-copy grid min-w-0 flex-1 gap-1">
                <span className="atlas-mission-heading flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                  <MissionName as="b" name={mission.name} className="atlas-mission-title min-w-0 font-medium" />
                  <span className={stateBadge} hidden={mission.stateHidden}>{mission.stateLabel}</span>
                  <span className="atlas-pending ml-auto shrink-0 rounded-sm bg-primary-soft px-1.5 py-px text-[calc(11px*var(--fs,1))] leading-snug text-primary tabular-nums" hidden={!mission.pending}>{mission.pending}</span>
                </span>
                <span className="atlas-mission-project text-xs text-muted-foreground" hidden={mission.projectHidden}>{mission.project}</span>
                <span className="atlas-mission-stats text-xs text-muted-foreground [overflow-wrap:anywhere]" hidden={!mission.stats}>{mission.stats}</span>
                <span className="atlas-request-preview border-t border-sidebar-border pt-1 text-xs leading-snug text-primary [overflow-wrap:anywhere]" hidden={!mission.preview}>{mission.preview}</span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </Rail>
  );
}
