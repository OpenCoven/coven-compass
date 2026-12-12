import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { kitParts } from "@/lib/kit-parts";

/**
 * shadcn Card on the mission inspector's sections, which syncInspect in dist/index.html rebuilds on every redraw:
 * the brief's sections (Card, CardHeader with its CardTitle, CardContent), the success policy, the council's and
 * the agents' groups, and the tasks' one list. Through the kit parts bridge (ui/src/lib/kit-parts.tsx), so the
 * page keeps every node it focuses and restores.
 */
const PARTS = {
  card: <Card />,
  header: <CardHeader />,
  title: <CardTitle />,
  content: <CardContent />,
} as const;
export type CardPart = keyof typeof PARTS;

/** A Card starts a piece of the kit. */
const ROOTS = new Set<CardPart>(["card"]);

/**
 * The inspector's measure: it is narrow, so a Card keeps the page's padding (dist/atlas.css) and stacks its parts
 * as the sections did. Written out here so Tailwind generates them.
 */
const SITES = {
  /* A brief section: its header and content follow each other (the content's first group keeps its own 9px). */
  "inspect-section": "gap-0",
  "inspect-header": "gap-0 px-0",
  "inspect-content": "px-0",
  /* A council or agents group: its rows stack as they did. */
  "inspect-group": "gap-0",
  /* The tasks' list: one surface with the page's 12px sides; its rows bring their own padding. */
  "inspect-list": "gap-0 px-3 py-0",
} as const;
export type CardSite = keyof typeof SITES;

/** Give a page node a Card part's markup; see kitParts. */
export const cardPart = kitParts("card", PARTS, SITES, ROOTS);
