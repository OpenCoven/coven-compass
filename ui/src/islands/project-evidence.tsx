import { Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DialogClose, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { fieldFocus } from "./field-focus";
import { cn } from "@/lib/utils";
import { IslandDialog } from "./island-dialog";

export type ProjectEvidenceModel = {
  open: boolean;
  /** The agent search changed; dist/project-evidence.js reads the field and filters its rows. */
  onSearch: () => void;
  onClose: () => void;
};

const closed: ProjectEvidenceModel = { open: false, onSearch: () => {}, onClose: () => {} };
const raised = "gap-0.5 rounded-xl border-0 bg-card px-4 py-3 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.05),0_1px_2px_0_rgb(0_0_0/0.3)] ring-1 ring-white/[0.06]";
const eyebrow = "text-[calc(10.5px*var(--fs,1))] font-medium tracking-[0.08em] text-subtle uppercase";
// The app's dialogs mark keyboard focus with its own outline (dist/modal-surfaces.css), on island controls too.
const plainFocus = "focus-visible:border-transparent focus-visible:ring-0";

/**
 * Project evidence (#projectEvidence): what the selected Project's records show. It is a Sheet on the right edge
 * from 768px up and a bottom Drawer on phones.
 *
 * dist/project-evidence.js keeps which Project is shown, the counts, the pending requests and the agent rows.
 * It writes them into the parts below by ID, as it did when they were static markup, so they are rendered once
 * with no content of their own. The sheet is in the page only while it is open.
 */
export function ProjectEvidence({ model }: { model: ProjectEvidenceModel | null }) {
  const m = model ?? closed;
  return (
    <IslandDialog
      id="projectEvidence"
      open={m.open}
      onDismiss={m.onClose}
      labelledBy="projectEvidenceTitle"
      describedBy="projectEvidenceSource"
      shell="sheet"
      className="w-[min(32rem,calc(100%-1.5rem))] max-w-none sm:max-w-none"
      drawerClassName="h-[46rem]"
    >
      {shell => (
        <>
          <div className={cn("flex shrink-0 items-start gap-3 border-b border-white/[0.06] pr-3 pb-4 pl-6 compact:pl-4", shell === "drawer" ? "pt-2" : "pt-5")}>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <DialogTitle id="projectEvidenceTitle" className="text-lg leading-tight font-semibold tracking-[-0.01em] [overflow-wrap:anywhere]" />
              <DialogDescription id="projectEvidenceSource" className="text-xs text-muted-foreground [overflow-wrap:anywhere]" />
            </div>
            <DialogClose asChild>
              <Button id="closeProjectEvidence" variant="ghost" size="icon" aria-label="Close" className={cn("size-8 shrink-0 text-muted-foreground hover:text-foreground compact:size-11", plainFocus)}>
                <X aria-hidden />
              </Button>
            </DialogClose>
          </div>
          <div className="project-evidence-body scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] compact:px-4">
            <dl id="projectEvidenceCounts" className="grid grid-cols-2 gap-2">
              <Card className={raised}>
                <dt className={eyebrow}>Missions</dt>
                <dd id="projectEvidenceMissions" className="font-mono text-base [overflow-wrap:anywhere]" />
              </Card>
              <Card className={raised}>
                <dt className={eyebrow}>Delegated agents</dt>
                <dd id="projectEvidenceAgents" className="font-mono text-base [overflow-wrap:anywhere]" />
              </Card>
            </dl>
            <section className="evidence-blockers">
              <div className="evidence-section-head">
                <h3>Awaiting approval</h3>
                <span id="projectEvidencePending" />
              </div>
              <ul id="projectEvidenceBlockers" />
            </section>
            <section className="evidence-agents">
              <details id="projectEvidenceBrowser">
                <summary>
                  Browse agents <span id="projectEvidenceBrowseCount" />
                </summary>
                <span id="projectEvidenceResult" role="status" />
                <div id="projectEvidenceTools" className="my-2">
                  <label htmlFor="projectEvidenceSearch" className="sr-only">Find agents</label>
                  <InputGroup className={cn("h-9.5 border-input! bg-background/70 [box-shadow:inset_0_1px_3px_0_rgb(0_0_0/0.4)]! compact:h-11", fieldFocus)}>
                    <InputGroupAddon>
                      <Search aria-hidden />
                    </InputGroupAddon>
                    <InputGroupInput id="projectEvidenceSearch" type="search" placeholder="Find agents" autoComplete="off" onInput={m.onSearch} className="focus-visible:outline-none! compact:text-base" />
                  </InputGroup>
                </div>
                <p id="projectEvidenceNoMarks" />
                <div id="projectEvidenceMarks" />
              </details>
            </section>
          </div>
        </>
      )}
    </IslandDialog>
  );
}
