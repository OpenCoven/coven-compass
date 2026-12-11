import { ArrowLeft, CircleAlert, CircleCheck, Clock, FlaskConical, FolderOpen, Loader, RefreshCw, Unplug, type LucideIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { Slot } from "./slot";

export type ProjectionPageModel = {
  title: string;
  /** Which source was asked for, and that the simulation is not running. */
  source: string;
  /** The projection's availability: unavailable, stale, reconciling, fresh or synthetic. */
  state: string;
  /** "Loading" until the source has been read. */
  label: string;
  message: string;
  /** The source's own label, marked not authoritative. */
  detail: string;
  observed: { at: string; text: string } | null;
  /** A complete observation with no Projects says so. */
  note: string;
  caption: string;
  headings: string[];
  rows: string[][];
  /** The Brief policy case (dist/brief-policy-view.js draws it), when the scenario is one. */
  brief: HTMLElement | null;
  /** The page was asked for a Brief policy case. It lists no Projects, whether or not the case could be read. */
  briefCase: boolean;
  links: { href: string; text: string; current: boolean }[];
  /** The way back to the simulation. */
  home: string;
};

const ICONS: Record<string, LucideIcon> = { unavailable: CircleAlert, stale: Clock, reconciling: RefreshCw, fresh: CircleCheck, synthetic: FlaskConical };
// The kit's raised surface: depth from an inner highlight and a hairline, not from a heavy border.
const raised = "gap-0 rounded-2xl border-0 bg-card py-0 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.05),0_1px_2px_0_rgb(0_0_0/0.3),0_24px_64px_-24px_rgb(0_0_0/0.6)] ring-1 ring-white/[0.07]";
const quiet = "text-muted-foreground";

/**
 * The page a projection source other than the simulation shows instead of the app: a fixture scenario, or a
 * source that does not exist (`?source=fixture&scenario=does-not-exist`, `?source=live`).
 *
 * dist/projection-source.js reads the source and describes it; this draws the description. When there are no
 * Projects to list it says so and offers the way back to the simulation.
 */
export function ProjectionPage({ model: m }: { model: ProjectionPageModel | null }) {
  if (!m) return null;
  const loading = m.label === "Loading";
  const trouble = m.state === "unavailable" && !loading;
  const waiting = m.state === "stale" || m.state === "reconciling";
  const Icon = loading ? Loader : (ICONS[m.state] ?? CircleAlert);
  const listed = m.rows.length > 0;
  const nothing = !listed && !m.brief && !m.briefCase && !loading;
  const back = (variant: "default" | "outline") => (
    <Button asChild variant={variant} size="sm" className={cn("no-underline compact:h-11", variant === "outline" && "text-foreground")}>
      <a href={m.home}>
        <ArrowLeft aria-hidden />
        Return to simulation
      </a>
    </Button>
  );

  return (
    <main className={cn("projection-view mx-auto flex min-h-dvh w-full flex-col justify-start px-4 py-8 text-sm text-foreground sm:px-6 sm:py-14 short:py-4!", listed || m.brief ? "max-w-[62rem]" : "max-w-[46rem]")} aria-labelledby="projectionTitle">
      <Card className={raised}>
        <CardHeader className="gap-1 border-b border-white/[0.06] px-6 pt-5 pb-5! max-sm:grid-cols-1! compact:px-4">
          <CardTitle>
            <h1 id="projectionTitle" className="text-lg leading-tight font-semibold tracking-[-0.01em]">{m.title}</h1>
          </CardTitle>
          <CardDescription>
            <p className={cn("pv-source text-[calc(13px*var(--fs,1))] [overflow-wrap:anywhere]", quiet)}>{m.source}</p>
          </CardDescription>
          {!nothing && !loading ? <CardAction className="row-span-2 self-center max-sm:col-start-1 max-sm:row-span-1 max-sm:row-start-3 max-sm:mt-2 max-sm:justify-self-start">{back("outline")}</CardAction> : null}
        </CardHeader>
        <CardContent className="flex flex-col gap-4 px-6 py-5 compact:px-4 short:gap-3 short:py-4">
          <Alert
            role="status"
            aria-live="polite"
            data-state={m.state}
            className={cn(
              "pv-status rounded-xl border-white/[0.08] bg-background/60 px-4 py-3.5 [overflow-wrap:anywhere] [box-shadow:inset_0_1px_3px_0_rgb(0_0_0/0.4)]",
              trouble && "border-destructive/45 [&>svg]:text-destructive",
              waiting && "border-attention/35",
            )}
          >
            <Icon aria-hidden className={cn(!trouble && quiet)} />
            <AlertTitle className={cn("pv-badge line-clamp-none font-mono text-[calc(11px*var(--fs,1))] leading-5 font-medium tracking-[0.06em] uppercase", trouble ? "text-destructive" : "text-foreground")}>{m.label}</AlertTitle>
            {loading ? null : (
              <AlertDescription className="gap-1.5 text-[calc(13px*var(--fs,1))]">
                <p className="text-foreground">{m.message}</p>
                <div className="pv-source">{m.detail}</div>
                {m.observed ? (
                  <div className="pv-source">
                    Fixture observation · <time dateTime={m.observed.at}>{m.observed.text}</time>
                  </div>
                ) : null}
                {m.note ? <p>{m.note}</p> : null}
              </AlertDescription>
            )}
          </Alert>

          <Slot node={m.brief} className={m.brief ? "contents" : "hidden"} />

          <div className="pv-scroll overflow-x-auto [&>[data-slot=table-container]]:overflow-visible" hidden={!listed}>
            <Table className="pv-table border-collapse text-[calc(13px*var(--fs,1))]" hidden={!listed}>
              {listed ? (
                <>
                  <TableCaption className={cn("pv-source mt-0 mb-1 caption-top text-left text-[calc(13px*var(--fs,1))]", quiet)}>{m.caption}</TableCaption>
                  <TableHeader className="max-sm:hidden">
                    <TableRow className="pv-head border-white/[0.08] hover:bg-transparent">
                      {m.headings.map(heading => (
                        <TableHead key={heading} scope="col" className={cn("h-9 px-0 pr-4 text-xs font-medium", quiet)}>
                          {heading}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {m.rows.map((row, index) => (
                      <TableRow key={index} className="border-white/[0.06] hover:bg-transparent max-sm:block max-sm:py-2.5">
                        {row.map((value, column) => (
                          <TableCell
                            key={column}
                            data-label={m.headings[column]}
                            className="px-0 py-2.5 pr-4 align-top whitespace-normal max-sm:grid max-sm:grid-cols-[7.5em_minmax(0,1fr)] max-sm:gap-2 max-sm:py-0.5 max-sm:pr-0 max-sm:before:text-muted-foreground max-sm:before:content-[attr(data-label)]"
                          >
                            {column === 1 || column === 2 ? <code className="font-mono text-xs [overflow-wrap:anywhere]">{value}</code> : value}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </>
              ) : null}
            </Table>
          </div>

          {nothing ? (
            <Empty className="gap-4 rounded-xl border border-white/[0.08] p-8 md:p-10 short:gap-2 short:p-4!">
              <EmptyHeader>
                <EmptyMedia variant="icon" className="mb-1 bg-white/[0.05] text-muted-foreground ring-1 ring-white/[0.06] short:hidden">{trouble ? <Unplug aria-hidden /> : <FolderOpen aria-hidden />}</EmptyMedia>
                <EmptyTitle className="text-base">No Projects shown</EmptyTitle>
              </EmptyHeader>
              <EmptyContent>{back("default")}</EmptyContent>
            </Empty>
          ) : null}
        </CardContent>
        <CardFooter className="border-t border-white/[0.06] bg-black/25 px-6 pt-3! pb-3 compact:px-4">
          <nav aria-label="Projection sources" className="-mx-2 flex flex-wrap items-center gap-x-0.5 gap-y-1">
            {m.links.map(link => (
              <Button key={link.href} asChild variant="ghost" size="sm" className={cn("h-8 px-2 text-[calc(13px*var(--fs,1))] font-normal no-underline compact:h-11 compact:px-3", link.current ? "bg-accent text-foreground" : quiet)}>
                <a href={link.href} aria-current={link.current ? "page" : undefined}>
                  {link.text}
                </a>
              </Button>
            ))}
          </nav>
        </CardFooter>
      </Card>
    </main>
  );
}
