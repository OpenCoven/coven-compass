import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowUp,
  AudioLines,
  Castle,
  ChartColumn,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code,
  Crown,
  Diamond,
  FlaskConical,
  Info,
  LayoutGrid,
  ListTree,
  Lock,
  Map as MapIcon,
  PanelLeftClose,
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
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  useSidebar,
} from '@/components/ui/sidebar';
import { Slider } from '@/components/ui/slider';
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
 * Each rail carries its own collapse button (icon only, mirrored left and right). A closed rail leaves a
 * full-height, ultra-thin tab on its edge with a vertical label; pressing anywhere on it reopens the rail.
 * Opening focuses the rail itself and collapsing focuses its tab, so focus never drops to <body> and no
 * tooltip pops on a programmatic focus. Phone sheets focus themselves on open and hand focus back to the tab on
 * close (Radix only returns focus to a Dialog.Trigger, and these sheets open from state). */

const railIds = {
  projects: { panel: 'compass-projects', tab: 'compass-projects-tab', collapse: 'compass-projects-collapse' },
  psyche: { panel: 'compass-psyche', tab: 'compass-psyche-tab', collapse: 'compass-psyche-collapse' },
};

function focusAfterRender(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.focus({ preventScroll: true }));
}

function RailTab({ side, label, id, controls, expanded, count, shortcut, onToggle }: {
  side: 'left' | 'right'; label: string; id: string; controls?: string; expanded: boolean; count?: number; shortcut?: string; onToggle: () => void;
}) {
  const Chevron = side === 'left' ? ChevronRight : ChevronLeft;
  const name = 'Open ' + label + (count ? ', ' + count + ' pending requests' : '');
  return (
      <button
        type="button"
        title={shortcut ? 'Open ' + label + ' (' + shortcut + ')' : undefined}
        id={id}
        aria-label={name}
        aria-expanded={expanded}
        aria-controls={controls}
        onClick={onToggle}
        className={cn(
          'group/rail flex h-svh w-7 shrink-0 cursor-pointer flex-col items-center justify-center gap-3 bg-sidebar text-muted-foreground transition-colors',
          'hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset',
          side === 'left' ? 'border-r' : 'border-l',
        )}
      >
        {count ? (
          <Badge aria-hidden className="h-4.5 min-w-4.5 rounded-full px-1 font-mono text-[10px]">{count}</Badge>
        ) : null}
        <span aria-hidden className="text-xs font-medium tracking-wide [writing-mode:vertical-rl]">{label}</span>
        <Chevron
          aria-hidden
          className={cn('size-3.5 text-primary transition-transform', side === 'left' ? 'group-hover/rail:translate-x-0.5' : 'group-hover/rail:-translate-x-0.5')}
        />
      </button>
  );
}

function CollapseButton({ side, label, id, controls, onCollapse }: { side: 'left' | 'right'; label: string; id: string; controls?: string; onCollapse: () => void }) {
  const Icon = side === 'left' ? PanelLeftClose : PanelRightClose;
  return (
    <Tip label={'Collapse ' + label + (side === 'left' ? ' (⌘B)' : '')} side="bottom">
      <Button variant="ghost" size="icon" id={id} className="size-8 shrink-0 text-muted-foreground hover:text-foreground" aria-label={'Collapse ' + label} aria-expanded aria-controls={controls} onClick={onCollapse}>
        <Icon aria-hidden />
      </Button>
    </Tip>
  );
}

function ProjectsTab() {
  const { open, openMobile, isMobile, toggleSidebar } = useSidebar();
  if (open && !isMobile) return null;
  return (
    <RailTab
      side="left"
      label="Projects"
      id={railIds.projects.tab}
      controls={isMobile ? undefined : railIds.projects.panel}
      expanded={isMobile && openMobile}
      shortcut="⌘B"
      onToggle={() => {
        toggleSidebar();
        if (!isMobile) focusAfterRender(railIds.projects.panel);
      }}
    />
  );
}

/* ── Left rail: Projects and their missions in one Sidebar ─────────────────────────────── */

function ProjectsSidebar() {
  const { open, isMobile, toggleSidebar } = useSidebar();
  // Off canvas, the collapsed rail is still in the DOM; inert keeps it out of the tab order.
  return (
    <Sidebar collapsible="offcanvas" id={railIds.projects.panel} tabIndex={-1} role="region" aria-label="Projects" className="outline-none" inert={!isMobile && !open} mobileReturnFocusId={railIds.projects.tab}>
      <SidebarHeader>
        <div className="flex items-center gap-1">
          <SidebarMenu className="min-w-0 flex-1">
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" asChild className="hover:bg-transparent active:bg-transparent">
                <div>
                  <span className="flex size-8 items-center justify-center rounded-md bg-primary-soft text-primary">
                    <Crown className="size-4" aria-hidden />
                  </span>
                  <span className="grid flex-1 text-left leading-tight">
                    <span className="font-medium">Coven Compass</span>
                    <span className="text-xs text-muted-foreground">Local simulation</span>
                  </span>
                </div>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
          <CollapseButton
            side="left"
            label="Projects"
            id={railIds.projects.collapse}
            controls={isMobile ? undefined : railIds.projects.panel}
            onCollapse={() => {
              toggleSidebar();
              if (!isMobile) focusAfterRender(railIds.projects.tab);
            }}
          />
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input aria-label="Search projects or missions" placeholder="Search projects or missions" className="h-8 bg-background pl-8 text-sm" />
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Projects</SidebarGroupLabel>
          <Tip label="New project" side="right">
            <SidebarGroupAction aria-label="New project">
              <Plus />
            </SidebarGroupAction>
          </Tip>
          <SidebarGroupContent>
            <SidebarMenu>
              {projects.map(project => {
                const active = project.name === 'psyche-build';
                return (
                  <SidebarMenuItem key={project.name}>
                    <SidebarMenuButton isActive={active} tooltip={project.name} className={cn(project.dormant && 'text-muted-foreground')}>
                      <Castle aria-hidden />
                      <span>{project.name}</span>
                    </SidebarMenuButton>
                    {project.requests > 0 ? (
                      <SidebarMenuBadge className="bg-primary-soft text-primary">{project.requests}</SidebarMenuBadge>
                    ) : project.dormant ? (
                      <SidebarMenuBadge className="font-normal text-subtle">Dormant</SidebarMenuBadge>
                    ) : null}
                    {active && (
                      <SidebarMenuSub>
                        {missions.map(mission => (
                          <SidebarMenuSubItem key={mission.name}>
                            <SidebarMenuSubButton href="#" isActive={mission.name === 'Review readiness'}>
                              <span>{mission.name}</span>
                              {mission.requests > 0 && (
                                <span className="ml-auto font-mono text-[11px] text-primary">{mission.requests}</span>
                              )}
                            </SidebarMenuSubButton>
                          </SidebarMenuSubItem>
                        ))}
                      </SidebarMenuSub>
                    )}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Seal lab">
              <FlaskConical aria-hidden />
              <span>Seal lab</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Map key">
              <Info aria-hidden />
              <span>Map key</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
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

function Header() {
  const [view, setView] = useState('map');
  return (
    <header className="@container/header flex h-12 shrink-0 items-center gap-2 border-b px-3">
      <Breadcrumb className="min-w-0 overflow-hidden">
        <BreadcrumbList className="flex-nowrap">
          <BreadcrumbItem className="hidden @lg/header:inline-flex">
            <BreadcrumbLink href="#">Coven</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator className="hidden @lg/header:block" />
          <BreadcrumbItem>
            <BreadcrumbPage className="truncate font-medium">psyche-build</BreadcrumbPage>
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
      </div>
    </header>
  );
}

/* ── Context bar: the oldest pending request, once ─────────────────────────────────────── */

function ApprovalBar({ onReview }: { onReview: () => void }) {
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

function Inbox({ onReview }: { onReview: () => void }) {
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

function PsycheBody({ onReview }: { onReview: () => void }) {
  return (
    <Tabs defaultValue="conversation" className="flex min-h-0 flex-1 flex-col gap-0">
      <div className="border-b px-3 pb-2">
        <TabsList className="w-full">
          <TabsTrigger value="conversation">Conversation</TabsTrigger>
          <TabsTrigger value="inbox" className="gap-1.5">
            Inbox <Badge className="h-4.5 min-w-4.5 rounded-full px-1 font-mono text-[10px]">3</Badge>
          </TabsTrigger>
          <TabsTrigger value="familiars">Familiars</TabsTrigger>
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

function PsycheRail({ open, onOpenChange, onReview }: { open: boolean; onOpenChange: (open: boolean) => void; onReview: () => void }) {
  const isMobile = useIsMobile();
  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          showCloseButton={false}
          className="w-full gap-0 bg-sidebar p-0 outline-none sm:max-w-md"
          onOpenAutoFocus={event => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}
          onCloseAutoFocus={event => { event.preventDefault(); document.getElementById(railIds.psyche.tab)?.focus({ preventScroll: true }); }}
        >
          <SheetHeader className="flex-row items-center gap-2 border-b px-3 py-2">
            <SheetTitle className="flex items-center gap-2"><Crown className="size-4 text-primary" aria-hidden />Psyche</SheetTitle>
            <SheetDescription className="sr-only">Conversation with Psyche and the council leads</SheetDescription>
            <span className="ml-auto" />
            <CollapseButton side="right" label="Psyche" id={railIds.psyche.collapse} onCollapse={() => onOpenChange(false)} />
          </SheetHeader>
          <PsycheBody onReview={onReview} />
        </SheetContent>
      </Sheet>
    );
  }
  if (!open) return null;
  return (
    <aside id={railIds.psyche.panel} aria-label="Psyche" tabIndex={-1} className="flex outline-none h-svh w-[380px] shrink-0 flex-col border-l bg-sidebar text-sidebar-foreground">
      <div className="flex h-12 shrink-0 items-center gap-2 px-3">
        <Crown className="size-4 text-primary" aria-hidden />
        <span className="font-medium">Psyche</span>
        <span className="ml-auto" />
        <CollapseButton
          side="right"
          label="Psyche"
          id={railIds.psyche.collapse}
          controls={railIds.psyche.panel}
          onCollapse={() => {
            onOpenChange(false);
            focusAfterRender(railIds.psyche.tab);
          }}
        />
      </div>
      <PsycheBody onReview={onReview} />
    </aside>
  );
}

/* ── Request dialog ─────────────────────────────────────────────────────────────────── */

function RequestDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const facts = [
    ['User', 'Sample operator'],
    ['Device', 'Sample workstation'],
    ['Approver', 'Sample reviewer'],
    ['Project', 'psyche-build'],
    ['Mission', 'Review readiness'],
    ['Requesting familiar', 'Cody'],
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <ShieldAlert className="size-4 text-destructive" aria-hidden /> Awaiting approval · Local simulation
          </div>
          <DialogTitle className="text-lg">Write outside its locations</DialogTitle>
          <DialogDescription>
            Cody may not write beyond its locations alone. Your answer applies to this request only.
          </DialogDescription>
        </DialogHeader>
        <code className="rounded-md border bg-muted px-2 py-1 font-mono text-sm">/native/ios/Config</code>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        <DialogFooter className="items-center sm:justify-between">
          <span className="text-xs text-subtle">UI kit preview · choices here are not recorded</span>
          <div className="flex gap-2">
            <DialogClose asChild><Button variant="outline">Hold</Button></DialogClose>
            <DialogClose asChild><Button>Allow once</Button></DialogClose>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Page ───────────────────────────────────────────────────────────────────────────── */

export function KitApp() {
  const isMobile = useIsMobile();
  // Desktop opens with Psyche docked; phones start on the map and open Psyche as a sheet.
  const [psycheChoice, setPsycheChoice] = useState<boolean | null>(null);
  const psycheOpen = psycheChoice ?? !isMobile;
  const [reviewOpen, setReviewOpen] = useState(false);
  return (
    <TooltipProvider delayDuration={300}>
      <SidebarProvider className="h-svh overflow-hidden">
        <ProjectsSidebar />
        <ProjectsTab />
        <SidebarInset className="h-svh min-w-0 overflow-hidden">
          <Header />
          <ApprovalBar onReview={() => setReviewOpen(true)} />
          <MapStage />
          <ReplayBar />
        </SidebarInset>
        {(isMobile || !psycheOpen) && (
          <RailTab
            side="right"
            label="Psyche"
            id={railIds.psyche.tab}
            controls={isMobile ? undefined : railIds.psyche.panel}
            expanded={psycheOpen}
            count={3}
            onToggle={() => {
              setPsycheChoice(true);
              if (!isMobile) focusAfterRender(railIds.psyche.panel);
            }}
          />
        )}
        <PsycheRail open={psycheOpen} onOpenChange={setPsycheChoice} onReview={() => setReviewOpen(true)} />
        <RequestDialog open={reviewOpen} onOpenChange={setReviewOpen} />
      </SidebarProvider>
    </TooltipProvider>
  );
}
