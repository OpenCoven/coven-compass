import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import {
  ArrowRight,
  ArrowUp,
  AudioLines,
  Castle,
  Check,
  ChartColumn,
  ChevronDown,
  ChevronRight,
  Code,
  Crown,
  Diamond,
  FolderLock,
  Inbox as InboxIcon,
  FlaskConical,
  Info,
  LayoutGrid,
  ListTree,
  Lock,
  Map as MapIcon,
  PanelLeft,
  PanelLeftClose,
  PanelRight,
  PanelRightClose,
  Play,
  Plus,
  Scan,
  Search,
  ShieldAlert,
  Sparkles,
  Table,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Drawer, DrawerContent } from '@/components/ui/drawer';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  useSidebar,
} from '@/components/ui/sidebar';
import { Separator } from '@/components/ui/separator';
import { Slider } from '@/components/ui/slider';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';

import { familiars, messages, missions, projects, type Familiar } from './sample';

const familiarIcon: Record<Familiar, typeof Sparkles> = { Astra: Sparkles, Cody: Code, Echo: AudioLines, Charm: Diamond };
const familiarTone = Object.fromEntries(familiars.map(f => [f.name, f.tone])) as Record<Familiar, string>;

function Tip({ label, children, side }: { label: string; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  );
}

function FamiliarMark({ name, className }: { name: Familiar; className?: string }) {
  const Icon = familiarIcon[name];
  return (
    <span className={cn('inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-current/40 bg-current/10', familiarTone[name], className)}>
      <Icon className="size-3.5" aria-hidden />
    </span>
  );
}

/* ── Rail toggles ─────────────────────────────────────────────────────────────────────
 * After shadcn's sidebar-15 block (left and right sidebars): both rails toggle from buttons that always sit in
 * the workspace header, Projects at its left end and Psyche at its right, each beside a vertical separator.
 * A closed rail leaves no column. Focus stays on the toggle, as with shadcn's SidebarTrigger. Phone sheets focus
 * themselves on open and hand focus back to the toggle on close (Radix only returns focus to a Dialog.Trigger,
 * and these sheets open from state), and each sheet has its own close button on its inner side. */

const railIds = {
  projects: { panel: 'compass-projects', trigger: 'compass-projects-trigger', close: 'compass-projects-close' },
  psyche: { panel: 'compass-psyche', trigger: 'compass-psyche-trigger', close: 'compass-psyche-close' },
};

function RailToggle({ side, label, id, controls, expanded, count, shortcut, onToggle }: {
  side: 'left' | 'right'; label: string; id: string; controls?: string; expanded: boolean; count?: number; shortcut?: string; onToggle: () => void;
}) {
  const Icon = side === 'left' ? PanelLeft : PanelRight;
  const pending = count && !expanded ? count : 0;
  return (
    <Tip label={'Toggle ' + label + (shortcut ? ' (' + shortcut + ')' : '')} side="bottom">
      <Button
        variant="ghost"
        size="icon"
        id={id}
        data-rail-toggle={side}
        aria-label={'Toggle ' + label + (pending ? ', ' + pending + ' pending requests' : '')}
        aria-expanded={expanded}
        aria-controls={controls}
        onClick={onToggle}
        // A sheet hands focus back here in code when it closes; that focus is not :focus-visible after a tap, so
        // the tooltip stays shut (Radix skips its own focus handler when this one prevents default).
        onFocus={event => { if (!event.currentTarget.matches(':focus-visible')) event.preventDefault(); }}
        className="relative size-7 shrink-0 text-muted-foreground hover:text-foreground"
      >
        <Icon aria-hidden />
        {pending ? (
          <span aria-hidden className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 font-mono text-[10px] leading-none text-primary-foreground">
            {pending}
          </span>
        ) : null}
      </Button>
    </Tip>
  );
}

function ProjectsToggle() {
  const { open, openMobile, isMobile, toggleSidebar } = useSidebar();
  return (
    <RailToggle
      side="left"
      label="Projects"
      id={railIds.projects.trigger}
      controls={isMobile ? undefined : railIds.projects.panel}
      expanded={isMobile ? openMobile : open}
      shortcut="⌘B"
      onToggle={toggleSidebar}
    />
  );
}

// A sheet's own close button, on its inner side: the sheet covers the header toggle that opened it.
function SheetClose({ side, id, label, onClose }: { side: 'left' | 'right'; id: string; label: string; onClose: () => void }) {
  const Icon = side === 'left' ? PanelLeftClose : PanelRightClose;
  return (
    <Button variant="ghost" size="icon" id={id} aria-label={'Close ' + label} onClick={onClose} className="size-7 shrink-0 text-muted-foreground hover:text-foreground">
      <Icon aria-hidden />
    </Button>
  );
}

/* ── Left rail: Projects, after sidebar-15's SidebarLeft ──────────────────────────────────
 * Header: a switcher (sidebar-15's TeamSwitcher) with the Compass mark, opening the projects with ⌘1–⌘4.
 * Content: search and the main nav, then the projects as collapsible items whose missions are sub-items
 * (sidebar-15's NavWorkspaces), then the secondary nav pinned to the bottom. */

function ProjectSwitcher({ active, onSelect }: { active: string; onSelect: (project: string) => void }) {
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <div className="flex h-12 shrink-0 items-center gap-1 border-b border-sidebar-border px-2">
      <SidebarMenu className="min-w-0 flex-1">
        <SidebarMenuItem>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton className="w-fit max-w-full px-1.5 data-[state=open]:bg-sidebar-accent">
                <img src="../icons/compass.png" alt="" width={20} height={20} className="size-5 shrink-0" />
                <span className="truncate font-medium">Coven Compass</span>
                <ChevronDown className="opacity-50" aria-hidden />
              </SidebarMenuButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-64 rounded-lg" align="start" side="bottom" sideOffset={4}>
              <DropdownMenuLabel className="text-xs text-muted-foreground">Projects</DropdownMenuLabel>
              {projects.map((project, index) => (
                <DropdownMenuItem key={project.name} onSelect={() => onSelect(project.name)} className="gap-2 p-2">
                  <span className="flex size-6 items-center justify-center rounded-sm border">
                    <Castle className="size-3.5 shrink-0" aria-hidden />
                  </span>
                  <span className={cn('truncate', project.dormant && 'text-muted-foreground')}>{project.name}</span>
                  {project.name === active ? <Check className="ml-auto size-4" aria-label="Active project" /> : null}
                  <DropdownMenuShortcut className={cn(project.name === active && 'ml-2')}>⌘{index + 1}</DropdownMenuShortcut>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem className="gap-2 p-2">
                <span className="flex size-6 items-center justify-center rounded-md border bg-background">
                  <Plus className="size-4" aria-hidden />
                </span>
                <span className="font-medium text-muted-foreground">New project</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarMenuItem>
      </SidebarMenu>
      {isMobile ? <SheetClose side="left" id={railIds.projects.close} label="Projects" onClose={() => setOpenMobile(false)} /> : null}
    </div>
  );
}

function ProjectsSidebar({ active, onSelect, onOpenPsyche }: { active: string; onSelect: (project: string) => void; onOpenPsyche: (tab?: string) => void }) {
  const { open, isMobile } = useSidebar();
  const nav = [
    { title: 'Map', icon: MapIcon, current: true },
    { title: 'Inbox', icon: InboxIcon, badge: 3, onClick: () => onOpenPsyche('inbox') },
    { title: 'Ask Psyche', icon: Sparkles, onClick: () => onOpenPsyche('conversation') },
  ];
  // Off canvas, the collapsed rail is still in the DOM; inert keeps it out of the tab order.
  return (
    <Sidebar collapsible="offcanvas" id={railIds.projects.panel} tabIndex={-1} role="region" aria-label="Projects" className="border-r-0 outline-none" inert={!isMobile && !open} mobileReturnFocusId={railIds.projects.trigger}>
      <SidebarHeader className="gap-0 p-0">
        <ProjectSwitcher active={active} onSelect={onSelect} />
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup className="gap-1">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <SidebarInput aria-label="Search projects or missions" placeholder="Search" className="pl-8" />
          </div>
          <SidebarMenu>
            {nav.map(item => (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton isActive={item.current} aria-current={item.current ? 'page' : undefined} onClick={item.onClick}>
                  <item.icon aria-hidden />
                  <span>{item.title}</span>
                </SidebarMenuButton>
                {item.badge ? <SidebarMenuBadge className="bg-primary-soft text-primary">{item.badge}</SidebarMenuBadge> : null}
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Projects</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {projects.map(project => {
                const current = project.name === active;
                const nested = project.name === 'psyche-build' ? missions : [];
                return (
                  <Collapsible key={project.name} defaultOpen={project.name === 'psyche-build'} asChild>
                    <SidebarMenuItem>
                      <SidebarMenuButton aria-current={current ? 'true' : undefined} onClick={() => onSelect(project.name)} className={cn(current && 'font-medium', project.dormant && 'text-muted-foreground')}>
                        <Castle aria-hidden />
                        <span>{project.name}</span>
                      </SidebarMenuButton>
                      {nested.length ? (
                        <CollapsibleTrigger asChild>
                          <SidebarMenuAction showOnHover aria-label={'Missions in ' + project.name} className="left-2 bg-sidebar-accent text-sidebar-accent-foreground data-[state=open]:rotate-90">
                            <ChevronRight />
                          </SidebarMenuAction>
                        </CollapsibleTrigger>
                      ) : null}
                      {project.requests > 0 ? (
                        <SidebarMenuBadge className="bg-primary-soft text-primary transition-opacity md:group-hover/menu-item:opacity-0 md:group-focus-within/menu-item:opacity-0">{project.requests}</SidebarMenuBadge>
                      ) : project.dormant ? (
                        <SidebarMenuBadge className="font-normal text-subtle transition-opacity md:group-hover/menu-item:opacity-0 md:group-focus-within/menu-item:opacity-0">Dormant</SidebarMenuBadge>
                      ) : null}
                      {/* Phones have no hover, so the add action would sit on the count: it shows from md up. */}
                      <SidebarMenuAction showOnHover aria-label={'New mission in ' + project.name} className="hidden md:flex">
                        <Plus />
                      </SidebarMenuAction>
                      {nested.length ? (
                        <CollapsibleContent>
                          <SidebarMenuSub>
                            {nested.map(mission => (
                              <SidebarMenuSubItem key={mission.name}>
                                <MissionHover name={mission.name} side="right">
                                  <SidebarMenuSubButton href="#" isActive={mission.name === 'Review readiness'}>
                                    <span>{mission.name}</span>
                                    {mission.requests > 0 && <span className="ml-auto font-mono text-[11px] text-primary">{mission.requests}</span>}
                                  </SidebarMenuSubButton>
                                </MissionHover>
                              </SidebarMenuSubItem>
                            ))}
                          </SidebarMenuSub>
                        </CollapsibleContent>
                      ) : null}
                    </SidebarMenuItem>
                  </Collapsible>
                );
              })}
              <SidebarMenuItem>
                <SidebarMenuButton className="text-sidebar-foreground/70">
                  <Plus aria-hidden />
                  <span>New project</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup className="mt-auto">
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton>
                  <FlaskConical aria-hidden />
                  <span>Seal lab</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton>
                  <Info aria-hidden />
                  <span>Map key</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}

/* ── Header: one row for place, view and panel toggles ─────────────────────────────────── */

const views = [
  { value: 'map', label: 'Map', icon: MapIcon },
  { value: 'table', label: 'Table', icon: Table },
  { value: 'timeline', label: 'Timeline', icon: ListTree },
  { value: 'compare', label: 'Compare', icon: ChartColumn },
];

function Header({ project, psycheToggle }: { project: string; psycheToggle: ReactNode }) {
  const [view, setView] = useState('map');
  return (
    <header className="@container/header flex h-12 shrink-0 items-center gap-2 border-b px-3">
      <ProjectsToggle />
      <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
      <Breadcrumb className="min-w-0 overflow-hidden">
        <BreadcrumbList className="flex-nowrap">
          <BreadcrumbItem className="hidden @lg/header:inline-flex">
            <BreadcrumbLink href="#">Coven</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator className="hidden @lg/header:block" />
          <BreadcrumbItem>
            <BreadcrumbPage className="truncate font-medium">{project}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <Badge variant="outline" className="hidden shrink-0 text-muted-foreground @4xl/header:inline-flex">Health unknown</Badge>

      <div className="ml-auto flex shrink-0 items-center gap-2">
        <ToggleGroup type="single" variant="outline" size="sm" value={view} onValueChange={v => v && setView(v)} aria-label="View">
          {views.map(({ value, label, icon: Icon }) => (
            <Tip key={value} label={label}>
              <ToggleGroupItem value={value} aria-label={label} className="gap-1.5 px-2.5">
                <Icon aria-hidden />
                <span className="hidden @5xl/header:inline">{label}</span>
              </ToggleGroupItem>
            </Tip>
          ))}
        </ToggleGroup>
        <Button variant="outline" size="sm" className="hidden @3xl/header:inline-flex">View evidence</Button>
        <Separator orientation="vertical" className="ml-1 data-[orientation=vertical]:h-4" />
        {psycheToggle}
      </div>
    </header>
  );
}

/* ── Context bar: the oldest pending request, once ─────────────────────────────────────── */

function ApprovalBar({ onReview }: { onReview: OpenReview }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-card px-3 py-2 text-sm">
      <ShieldAlert className="size-4 text-destructive" aria-hidden />
      <span className="font-medium">Awaiting approval</span>
      <span className="text-muted-foreground">Cody · Write outside its locations · Review readiness</span>
      <Badge variant="outline" className="text-subtle">Sample reviewer</Badge>
      <div className="ml-auto flex gap-2">
        <Button size="sm" variant="outline" onClick={onReview}>Review request</Button>
      </div>
    </div>
  );
}

/* ── Map stage: the vanilla renderer mounts here; this SVG only stands in for it ─────── */

function MapStandIn() {
  const boxes = [
    { x: 90, label: 'brand', note: 'No requests', dim: true },
    { x: 260, label: 'coven-cave', note: 'No requests' },
    { x: 560, label: 'psyche-build', note: '3 pending requests', hot: true },
    { x: 730, label: 'ui', note: 'No requests' },
  ];
  return (
    <svg viewBox="0 80 880 220" className="h-full w-full" role="img" aria-label="Stand-in for the Coven map">
      <defs>
        <pattern id="kit-grid" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M24 0H0V24" fill="none" stroke="rgb(255 255 255 / .03)" />
        </pattern>
      </defs>
      <rect y="80" width="880" height="220" fill="url(#kit-grid)" />
      <path d="M150 180H260M380 180H560M680 180H730" stroke="var(--input)" fill="none" />
      <path d="M170 180V110H440V180" stroke="var(--input)" strokeDasharray="4 4" fill="none" />
      <circle cx="440" cy="180" r="11" fill="var(--card)" stroke="var(--primary)" />
      <text x="440" y="210" textAnchor="middle" className="fill-muted-foreground text-[11px]">114 agents · 3 need you</text>
      {boxes.map(b => (
        <g key={b.label} opacity={b.dim ? 0.45 : 1}>
          <rect x={b.x - 60} y={120} width={120} height={120} rx={8} fill="var(--card)" stroke={b.hot ? 'var(--primary)' : 'var(--input)'} strokeDasharray={b.dim || b.hot ? '4 4' : undefined} />
          <text x={b.x} y={262} textAnchor="middle" className="fill-foreground text-[13px] font-medium">{b.label}</text>
          <text x={b.x} y={278} textAnchor="middle" className={cn('text-[11px]', b.hot ? 'fill-primary' : 'fill-muted-foreground')}>{b.note}</text>
        </g>
      ))}
    </svg>
  );
}

// The familiar key and the camera share the stage's bottom edge. When both can't fit on one row
// (a phone with both rail tabs showing), the camera stands up along the right edge instead.
const CAMERA_ROW_MIN = 400;

function useNarrow<T extends HTMLElement>(minimum: number) {
  const ref = useRef<T>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < minimum));
    observer.observe(node);
    return () => observer.disconnect();
  }, [minimum]);
  return [ref, narrow] as const;
}

function MapStage() {
  const [stage, narrow] = useNarrow<HTMLDivElement>(CAMERA_ROW_MIN);
  return (
    <div ref={stage} className="@container/stage relative min-h-0 flex-1 overflow-hidden">
      <Badge variant="outline" className="absolute top-3 left-3 z-10 bg-background/80 text-muted-foreground">
        Map island · the existing renderer mounts here
      </Badge>
      <div className="absolute inset-0 px-6 pt-12 pb-20">
        <MapStandIn />
      </div>

      <div className="absolute bottom-3 left-3 z-10 flex flex-wrap gap-1 rounded-lg border bg-card/95 p-1">
        {familiars.map(f => (
          <Tip key={f.name} label={`${f.name} · ${f.agents} delegated agents`}>
            <Button variant="ghost" size="sm" aria-label={`${f.name}, ${f.agents} delegated agents`} className="gap-2 px-1.5 text-muted-foreground hover:text-foreground @2xl/stage:px-2.5">
              <FamiliarMark name={f.name} className="size-5" />
              <span className="hidden @2xl/stage:inline" aria-hidden>{f.name}</span>
            </Button>
          </Tip>
        ))}
      </div>

      <ButtonGroup aria-label="Camera" orientation={narrow ? 'vertical' : 'horizontal'} className="absolute right-3 bottom-3 z-10 rounded-lg bg-card">
        {[
          { label: 'Zoom out', icon: ZoomOut },
          { label: 'Zoom in', icon: ZoomIn },
          { label: 'Fit view', icon: Scan },
          { label: 'Mission grid', icon: LayoutGrid },
          { label: 'Lock the map', icon: Lock },
        ].map(({ label, icon: Icon }) => (
          <Tip key={label} label={label}>
            <Button variant="outline" size="icon" aria-label={label}>
              <Icon aria-hidden />
            </Button>
          </Tip>
        ))}
      </ButtonGroup>
    </div>
  );
}

/* ── Replay ─────────────────────────────────────────────────────────────────────────── */

function ReplayBar() {
  const [speed, setSpeed] = useState('30');
  const [live, setLive] = useState(true);
  return (
    <div className="flex h-12 shrink-0 items-center gap-3 border-t bg-card px-3">
      <Tip label="Replay from the start">
        <Button variant="ghost" size="icon" aria-label="Replay from the start">
          <Play aria-hidden />
        </Button>
      </Tip>
      <Slider defaultValue={[96]} max={100} step={0.1} aria-label="Replay position" className="flex-1" />
      <span className="font-mono text-xs text-muted-foreground tabular-nums">05:09:27</span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="font-mono text-xs" aria-label={`Replay speed, ${speed} times`}>
            {speed}×
            <ChevronDown aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Replay speed</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuRadioGroup value={speed} onValueChange={setSpeed}>
            {['1', '10', '30', '60'].map(s => (
              <DropdownMenuRadioItem key={s} value={s}>{s}×</DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button variant="outline" size="sm" aria-pressed={live} onClick={() => setLive(!live)} className="gap-2">
        <span className={cn('size-1.5 rounded-full', live ? 'bg-primary shadow-[0_0_0_3px_var(--primary-soft)]' : 'bg-subtle')} />
        Live
      </Button>
    </div>
  );
}

/* ── Right rail: Psyche ─────────────────────────────────────────────────────────────── */

function Conversation() {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <ol className="flex flex-col gap-5 p-4">
          <li className="text-center text-xs text-subtle">Sample trace · reports are relayed word for word</li>
          {messages.map(m =>
            m.from === 'You' ? (
              <li key={m.time} className="ml-8 rounded-lg border bg-secondary px-3 py-2.5 text-sm">
                {m.text}
                <div className="mt-1 text-right text-xs text-subtle">You · {m.time}</div>
              </li>
            ) : (
              <li key={m.time} className="flex gap-3">
                {m.from === 'Psyche' ? (
                  <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border bg-primary-soft text-primary">
                    <Crown className="size-3.5" aria-hidden />
                  </span>
                ) : (
                  <FamiliarMark name={m.from as Familiar} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1.5 text-sm">
                    <span className={cn('font-medium', m.from !== 'Psyche' && familiarTone[m.from as Familiar])}>{m.from}</span>
                    {m.context && <span className="truncate text-muted-foreground">· {m.context}</span>}
                    <span className="ml-auto font-mono text-xs text-subtle">{m.time}</span>
                  </div>
                  <p className="mt-0.5 text-sm leading-relaxed">{m.text}</p>
                </div>
              </li>
            ),
          )}
        </ol>
      </div>
      <form className="m-3 rounded-lg border bg-background p-2" onSubmit={e => e.preventDefault()}>
        <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
          To <Badge variant="secondary">Every lead · 4</Badge>
        </div>
        <div className="flex items-center gap-2">
          <Input aria-label="Message the council" placeholder="Cody, why do you need this?" className="border-0 bg-transparent shadow-none focus-visible:ring-0" />
          <Kbd>Tab</Kbd>
          <Button size="icon" aria-label="Send" disabled>
            <ArrowUp aria-hidden />
          </Button>
        </div>
      </form>
    </div>
  );
}

function Inbox({ onReview }: { onReview: OpenReview }) {
  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="flex flex-col gap-3 p-4">
        {missions.filter(m => m.requests > 0).map(m => (
          <Card key={m.name} className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-sm">{m.name}</CardTitle>
              <CardDescription>{m.requests === 1 ? '1 pending request' : `${m.requests} pending requests`} · psyche-build</CardDescription>
            </CardHeader>
            <CardContent className="flex items-center gap-2 px-4">
              <FamiliarMark name={m.lead} className="size-6" />
              <span className="text-sm text-muted-foreground">Lead {m.lead}</span>
              <Button size="sm" variant="outline" className="ml-auto" onClick={onReview}>Review</Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

// Below the header, the tabs fill their own row: underlined (line variant), sitting on the row's bottom border.
const psycheTab =
  'h-full rounded-none px-2 text-[13px] group-data-[orientation=horizontal]/tabs:after:bottom-[-1px] after:bg-primary focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-inset focus-visible:outline-none';

// The tabs are the rail's header: a 48px row whose bottom border sits on the workspace header's line. On phones the
// sheet's close button leads the row, on its inner side.
function PsycheBody({ onReview, tab, onTabChange, lead }: { onReview: OpenReview; tab: string; onTabChange: (tab: string) => void; lead?: ReactNode }) {
  return (
    <Tabs value={tab} onValueChange={onTabChange} className="flex min-h-0 flex-1 flex-col gap-0">
      <div data-psyche-header className="flex h-12 shrink-0 items-center gap-1 border-b border-sidebar-border px-2">
        {lead}
        <TabsList variant="line" aria-label="Psyche" className="h-full! min-w-0 flex-1 gap-0 p-0">
          <TabsTrigger value="conversation" className={psycheTab}>Conversations</TabsTrigger>
          <TabsTrigger value="inbox" className={cn(psycheTab, 'gap-1.5')}>
            Inbox <Badge className="h-4.5 min-w-4.5 rounded-full px-1 font-mono text-[10px]">3</Badge>
          </TabsTrigger>
          <TabsTrigger value="familiars" className={psycheTab}>Familiars</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="conversation" className="flex min-h-0 flex-col">
        <Conversation />
      </TabsContent>
      <TabsContent value="inbox" className="flex min-h-0 flex-col">
        <Inbox onReview={onReview} />
      </TabsContent>
      <TabsContent value="familiars" className="p-4">
        <ul className="flex flex-col gap-2">
          {familiars.map(f => (
            <li key={f.name} className="flex items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm">
              <FamiliarMark name={f.name} />
              <span className="font-medium">{f.name}</span>
              <span className="ml-auto text-muted-foreground">{f.agents} agents</span>
            </li>
          ))}
        </ul>
      </TabsContent>
    </Tabs>
  );
}

/* After sidebar-15's SidebarRight: a shadcn Sidebar on the right with collapsible="none", shown or not by the
 * header toggle. It has no title row: its tabs are its header, on the workspace header's 48px line, and
 * "Psyche Orchestration" is its accessible name. Phones get a sheet whose tab row starts with a close button. */
function PsycheRail({ open, onOpenChange, onReview, tab, onTabChange }: {
  open: boolean; onOpenChange: (open: boolean) => void; onReview: OpenReview; tab: string; onTabChange: (tab: string) => void;
}) {
  const isMobile = useIsMobile();
  const name = 'Psyche Orchestration';
  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          showCloseButton={false}
          className="w-full gap-0 bg-sidebar p-0 outline-none sm:max-w-md"
          onOpenAutoFocus={event => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}
          onCloseAutoFocus={event => { event.preventDefault(); document.getElementById(railIds.psyche.trigger)?.focus({ preventScroll: true }); }}
        >
          <SheetHeader className="sr-only">
            <SheetTitle>{name}</SheetTitle>
            <SheetDescription>Conversations with Psyche and the council leads</SheetDescription>
          </SheetHeader>
          <PsycheBody
            onReview={onReview}
            tab={tab}
            onTabChange={onTabChange}
            lead={<SheetClose side="right" id={railIds.psyche.close} label="Psyche" onClose={() => onOpenChange(false)} />}
          />
        </SheetContent>
      </Sheet>
    );
  }
  if (!open) return null;
  return (
    <Sidebar
      side="right"
      collapsible="none"
      id={railIds.psyche.panel}
      role="region"
      aria-label={name}
      tabIndex={-1}
      className="sticky top-0 h-svh border-l outline-none"
      style={{ '--sidebar-width': '380px' } as CSSProperties}
    >
      <SidebarContent className="gap-0">
        <PsycheBody onReview={onReview} tab={tab} onTabChange={onTabChange} />
      </SidebarContent>
    </Sidebar>
  );
}

type OpenReview = (event: MouseEvent<HTMLElement>) => void;

/* ── Request dialog ─────────────────────────────────────────────────────────────────── */

// The request review dialog. It mirrors the app's approval dialog, with progressive disclosure: up front only
// what a decision needs (who asks, for what, where), and the rest (details, evidence, another response) folded
// into a tray of quiet rows. An open row lifts into its own card. Depth comes from surfaces, not colour: a raised
// request card holds a recessed path well, and the dialog sits on a darker footer. It opens from state, so it
// focuses its title on open and hands focus back to whatever opened it on close (Radix only does that for a
// Dialog.Trigger).
const raised = 'bg-linear-to-b from-white/[0.045] to-white/[0.01] shadow-[inset_0_1px_0_0_rgb(255_255_255/0.06),0_1px_3px_0_rgb(0_0_0/0.35)] ring-1 ring-white/[0.07]';
const eyebrow = 'text-[10.5px] font-medium tracking-[0.08em] text-subtle uppercase';
// Details, evidence and another response are tabs: a recessed segmented list over a raised panel.
const requestTab =
  'h-full rounded-md text-[13px] text-muted-foreground hover:text-foreground data-[state=active]:bg-white/[0.08] data-[state=active]:text-foreground data-[state=active]:shadow-[inset_0_1px_0_0_rgb(255_255_255/0.08),0_1px_2px_0_rgb(0_0_0/0.45)] dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-white/[0.08]';
const requestPanel = 'rounded-xl bg-card px-4 py-1.5 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.05),0_1px_2px_0_rgb(0_0_0/0.3)] ring-1 ring-white/[0.06] outline-none focus-visible:ring-2 focus-visible:ring-ring';

// Hover cards: a familiar's or a mission's summary, wherever its name is a link. Radix skips touch pointers, so
// on phones the name stays a plain link.
const hoverCard = 'w-72 rounded-xl border-white/[0.08] p-4 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.05),0_16px_40px_-12px_rgb(0_0_0/0.6)]';

function FamiliarHover({ name, children }: { name: Familiar; children: ReactNode }) {
  const familiar = familiars.find(f => f.name === name);
  const leads = missions.filter(m => m.lead === name).map(m => m.name);
  return (
    <HoverCard openDelay={200} closeDelay={100}>
      <HoverCardTrigger asChild>{children}</HoverCardTrigger>
      <HoverCardContent side="top" align="start" className={hoverCard}>
        <div className="flex gap-3">
          <FamiliarMark name={name} className="size-10 ring-4 ring-current/[0.07] [&_svg]:size-[18px]" />
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-sm font-medium">{name}</span>
            <span className="text-xs text-muted-foreground">Familiar · {familiar?.agents} delegated agents</span>
            <span className="text-xs text-subtle">{leads.length ? 'Leads ' + leads.join(', ') : 'Leads no mission'}</span>
          </div>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}

function MissionHover({ name, side = 'top', children }: { name: string; side?: 'top' | 'right'; children: ReactNode }) {
  const mission = missions.find(m => m.name === name);
  if (!mission) return <>{children}</>;
  return (
    <HoverCard openDelay={200} closeDelay={100}>
      <HoverCardTrigger asChild>{children}</HoverCardTrigger>
      {/* Beside the rail, a sub-item ends 32px inside the rail's edge: clear it by 8px. */}
      <HoverCardContent side={side} align="start" sideOffset={side === 'right' ? 40 : 8} className={hoverCard}>
        <div className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <span className="text-sm font-medium">{mission.name}</span>
            <Badge variant="outline" className={cn('shrink-0 font-normal', mission.requests ? 'text-warning' : 'text-muted-foreground')}>{mission.state}</Badge>
          </div>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <FamiliarMark name={mission.lead} className="size-5 [&_svg]:size-3" />Led by {mission.lead}
          </span>
          <dl className="grid grid-cols-2 gap-2">
            {[['Agents', mission.agents], ['Requests', mission.requests]].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-background/60 px-3 py-2 shadow-[inset_0_1px_2px_0_rgb(0_0_0/0.35)]">
                <dt className={eyebrow}>{label}</dt>
                <dd className="font-mono text-sm">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}

function FactList({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-white/[0.05] text-[13px]">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-4 py-1.5">
          <dt className="shrink-0 text-muted-foreground">{label}</dt>
          <dd className="min-w-0 truncate text-right">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function RequestDialog({ open, onOpenChange, returnFocus }: { open: boolean; onOpenChange: (open: boolean) => void; returnFocus: () => void }) {
  const [reply, setReply] = useState('');
  // shadcn's responsive dialog: a centred Dialog from md up, a bottom Drawer on phones. Both are Radix Dialogs, so the
  // body's DialogClose, DialogTitle and DialogDescription serve either shell.
  const isMobile = useIsMobile();
  const Root = isMobile ? Drawer : Dialog;
  const Content = isMobile ? DrawerContent : DialogContent;
  const subject = 'cursor-pointer rounded-sm underline-offset-4 outline-none decoration-white/30 hover:underline focus-visible:ring-2 focus-visible:ring-ring';
  return (
    <Root open={open} onOpenChange={next => { onOpenChange(next); if (!next) setReply(''); }}>
      <Content
        className={cn(
          'flex flex-col gap-0 overflow-hidden bg-popover p-0',
          isMobile
            ? 'border-white/[0.08] shadow-[inset_0_1px_0_0_rgb(255_255_255/0.05),0_-24px_64px_-12px_rgb(0_0_0/0.7)]'
            : 'max-h-[calc(100svh-2rem)] rounded-2xl shadow-[0_24px_64px_-12px_rgb(0_0_0/0.7)] sm:max-w-[38rem]',
        )}
        onOpenAutoFocus={event => { event.preventDefault(); document.getElementById('compass-request-title')?.focus(); }}
        onCloseAutoFocus={event => { event.preventDefault(); returnFocus(); }}
      >
        <div data-request-scroll className="flex min-h-0 flex-1 flex-col overflow-y-auto *:shrink-0">
          <DialogHeader className={cn('gap-2 px-6 pb-5 text-left', isMobile ? 'pt-3' : 'pt-6')}>
            <span className={cn('inline-flex items-center gap-2 text-xs font-medium text-warning', !isMobile && 'pr-8')}>
              <span className="relative flex size-1.5" aria-hidden>
                <span className="absolute inset-0 rounded-full bg-warning/40 blur-[3px]" />
                <span className="relative size-1.5 rounded-full bg-warning" />
              </span>
              Awaiting approval
              <span className="font-normal text-subtle">· Local simulation</span>
            </span>
            <DialogTitle id="compass-request-title" tabIndex={-1} className="text-[22px] leading-tight font-semibold tracking-[-0.01em] outline-none">
              Write outside its locations
            </DialogTitle>
            <DialogDescription className="text-[13.5px] leading-relaxed">
              Cody may not write outside its locations alone. Your answer applies to this request only.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3 px-6 pb-5 *:shrink-0">
            <section aria-label="Request" className={cn('rounded-xl p-1.5', raised)}>
              <div className="flex items-center gap-3 px-2.5 pt-2 pb-3">
                <FamiliarMark name="Cody" className="size-10 ring-4 ring-current/[0.07] [&_svg]:size-[18px]" />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[15px] font-medium">
                    <span className="sr-only">Requested by </span>
                    <FamiliarHover name="Cody">
                      <DialogClose className={subject}>Cody</DialogClose>
                    </FamiliarHover>
                  </span>
                  <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground">
                    <span className="sr-only">Mission </span>
                    <MissionHover name="Review readiness">
                      <DialogClose className={cn(subject, 'truncate')}>Review readiness</DialogClose>
                    </MissionHover>
                    <span className="text-subtle" aria-hidden>·</span>
                    <span className="sr-only">Project </span>
                    <span className="truncate">psyche-build</span>
                  </span>
                </div>
                <span aria-hidden className={cn(eyebrow, 'hidden self-start pt-1 sm:inline')}>Requested by</span>
              </div>
              <div className="flex items-center gap-3 rounded-lg bg-background/70 px-3.5 py-3 shadow-[inset_0_1px_3px_0_rgb(0_0_0/0.45)] ring-1 ring-white/[0.04] ring-inset">
                <FolderLock className="size-4 shrink-0 text-warning/80" aria-hidden />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className={eyebrow}>Write to</span>
                  <code className="truncate font-mono text-[13px] text-foreground">/native/ios/Config</code>
                </span>
              </div>
            </section>

            <Tabs defaultValue="details" className="gap-2">
              <TabsList aria-label="Request" className="h-9 w-full rounded-lg bg-black/25 p-1 ring-1 ring-white/[0.05]">
                {[['details', 'Details'], ['evidence', 'Evidence'], ['response', 'Response']].map(([value, label]) => (
                  <TabsTrigger key={value} value={value} className={requestTab}>{label}</TabsTrigger>
                ))}
              </TabsList>
              <TabsContent value="details" className={requestPanel}>
                <FactList rows={[['Approver', 'Sample reviewer'], ['User', 'Sample operator'], ['Device', 'Sample workstation']]} />
              </TabsContent>
              <TabsContent value="evidence" className={requestPanel}>
                <FactList rows={[['Gate', 'Write'], ['Agent', <span className="font-mono text-[12.5px]">cody-7f2</span>], ['Ward', 'Requires approval'], ['Asked', '14:32']]} />
              </TabsContent>
              <TabsContent value="response" className={cn(requestPanel, 'flex flex-col gap-2 py-3')}>
                <Textarea
                  aria-label="Other response"
                  placeholder="Tell Cody what to do instead"
                  value={reply}
                  onChange={event => setReply(event.target.value)}
                  className="min-h-20 resize-none border-white/[0.06] bg-background/70 text-[13px] shadow-[inset_0_1px_3px_0_rgb(0_0_0/0.4)]"
                />
                <div className="flex justify-end">
                  <DialogClose asChild>
                    <Button size="sm" variant="secondary" disabled={!reply.trim()}>Send reply</Button>
                  </DialogClose>
                </div>
              </TabsContent>
            </Tabs>
          </div>
        </div>

        <DialogFooter className="shrink-0 gap-3 border-t border-white/[0.06] bg-black/25 px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:items-center sm:justify-between">
          <DialogClose asChild>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Open inbox, 3 pending requests"
              className="group/inbox gap-2 self-center rounded-full pr-2.5 pl-2 text-muted-foreground hover:bg-white/[0.05] hover:text-foreground sm:-ml-2 sm:self-auto"
            >
              <InboxIcon aria-hidden />
              Open inbox
              <span aria-hidden className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white/[0.06] px-1.5 font-mono text-[11px] leading-none text-muted-foreground ring-1 ring-white/[0.08] ring-inset group-hover/inbox:text-foreground">
                3
              </span>
              <ArrowRight aria-hidden className="size-3.5! -ml-0.5 text-subtle transition-[translate,color] group-hover/inbox:translate-x-0.5 group-hover/inbox:text-foreground" />
            </Button>
          </DialogClose>
          <div className="flex gap-2">
            <DialogClose asChild><Button variant="outline" className="flex-1 bg-transparent sm:flex-none">Hold</Button></DialogClose>
            <DialogClose asChild>
              <Button className="flex-1 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.3),0_1px_2px_0_rgb(0_0_0/0.4)] sm:flex-none">
                <Check aria-hidden />Allow once
              </Button>
            </DialogClose>
          </div>
        </DialogFooter>
      </Content>
    </Root>
  );
}

/* ── Page ───────────────────────────────────────────────────────────────────────────── */

export function KitApp() {
  const isMobile = useIsMobile();
  // Desktop opens with Psyche docked; phones start on the map and open Psyche as a sheet.
  const [psycheChoice, setPsycheChoice] = useState<boolean | null>(null);
  const psycheOpen = psycheChoice ?? !isMobile;
  const [psycheTab, setPsycheTab] = useState('conversation');
  const [project, setProject] = useState('psyche-build');
  const openPsyche = (tab?: string) => {
    if (tab) setPsycheTab(tab);
    setPsycheChoice(true);
  };
  const [reviewOpen, setReviewOpen] = useState(false);
  // The button that opened the request dialog gets focus back when it closes. It comes from the click, because
  // WebKit does not focus a button on click.
  const reviewOpener = useRef<HTMLElement | null>(null);
  const openReview: OpenReview = event => {
    reviewOpener.current = event.currentTarget;
    setReviewOpen(true);
  };
  return (
    <TooltipProvider delayDuration={300}>
      <SidebarProvider className="h-svh overflow-hidden">
        <ProjectsSidebar active={project} onSelect={setProject} onOpenPsyche={openPsyche} />
        <SidebarInset className="h-svh min-w-0 overflow-hidden">
          <Header
            project={project}
            psycheToggle={
              <RailToggle
                side="right"
                label="Psyche"
                id={railIds.psyche.trigger}
                controls={isMobile ? undefined : railIds.psyche.panel}
                expanded={psycheOpen}
                count={3}
                onToggle={() => setPsycheChoice(!psycheOpen)}
              />
            }
          />
          <ApprovalBar onReview={openReview} />
          <MapStage />
          <ReplayBar />
        </SidebarInset>
        <PsycheRail open={psycheOpen} onOpenChange={setPsycheChoice} onReview={openReview} tab={psycheTab} onTabChange={setPsycheTab} />
        <RequestDialog open={reviewOpen} onOpenChange={setReviewOpen} returnFocus={() => reviewOpener.current?.focus({ preventScroll: true })} />
      </SidebarProvider>
    </TooltipProvider>
  );
}
