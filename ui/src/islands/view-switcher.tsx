import { ChartColumn, ListTree, Map as MapIcon, Table } from "lucide-react";

import { toggleVariants } from "@/components/ui/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const views = [
  { key: "map", label: "Map", icon: MapIcon },
  { key: "table", label: "Table", icon: Table },
  { key: "timeline", label: "Timeline", icon: ListTree },
  { key: "compare", label: "Compare", icon: ChartColumn },
] as const;

// In the header the tabs are joined like the kit's outline ToggleGroup. On phones dist/reader-views.js moves
// the host into the bottom dock, where dist/reader-views.css keeps its compact strip (unlayered, so it wins
// there): the header variant applies only inside #atlasViewSlot.
const tab = cn(
  "reader-view-tab",
  toggleVariants({ variant: "outline" }),
  "in-header:h-9 in-header:min-w-9 in-header:gap-1.5 in-header:rounded-none in-header:px-2.5 in-header:text-[calc(13px*var(--fs,1))] in-header:text-muted-foreground in-header:shadow-none in-header:first:rounded-l-md in-header:last:rounded-r-md in-header:not-first:border-l-0 in-header:focus-visible:z-10 in-header:aria-selected:bg-accent in-header:aria-selected:text-accent-foreground in-header:compact:h-11 in-header:compact:min-w-11",
);
// The selected view always shows its name; the others show theirs where the header has room, and in a tooltip.
const label = "reader-view-label in-header:hidden in-header:[[aria-selected=true]_&]:inline in-header:@5xl/header:inline";

// The vanilla code focuses a tab after a click; only keyboard focus should open its tooltip.
const quietFocus = (event: React.FocusEvent<HTMLElement>) => {
  if (!event.currentTarget.matches(":focus-visible")) event.preventDefault();
};

/**
 * Contents of the vanilla-owned #readerDisplay tablist (dist/reader-views.js keeps the host, where it sits,
 * selection, roving tabindex, arrow keys and clicks, and writes aria-selected and tabindex itself). Each tab
 * keeps its ID, data-view, accessible name and .reader-view-label.
 */
export function ViewSwitcher() {
  return (
    <span className="compass-ui dark contents">
      {views.map(({ key, label: name, icon: Icon }) => (
        <Tooltip key={key}>
          <TooltipTrigger asChild>
            <button
              type="button"
              role="tab"
              id={"reader-view-" + key}
              data-view={key}
              aria-label={name}
              aria-selected="false"
              aria-controls={key === "map" ? "stage" : "readerWorkspace"}
              tabIndex={-1}
              onFocus={quietFocus}
              className={tab}
            >
              <Icon aria-hidden />
              <span className={label}>{name}</span>
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">{name}</TooltipContent>
        </Tooltip>
      ))}
    </span>
  );
}
