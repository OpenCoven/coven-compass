import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PortalContainer } from "@/lib/portal";
import { ApprovalBar, type ApprovalBarModel } from "./approval-bar";
import { ApprovalDialog, type ApprovalDialogModel } from "./approval-dialog";
import { cardPart } from "./card-parts";
import { formPart } from "./form-fields";
import { MapKey, type MapKeyModel } from "./map-key";
import { MissionEditor, type MissionEditorModel } from "./mission-editor";
import { MissionHeader, type MissionHeaderModel } from "./mission-header";
import { MissionsRail, type MissionsRailModel, ProjectsRail, type ProjectsRailModel } from "./left-rail";
import { ProjectEvidence, type ProjectEvidenceModel } from "./project-evidence";
import { ProjectionPage, type ProjectionPageModel } from "./projection-page";
import { PsycheRail, type PsycheRailModel } from "./psyche-rail";
import { SealLab, type SealLabModel } from "./seal-lab";
import { ReviewQueue, type ReviewQueueModel } from "./review-queue";
import { ViewSwitcher } from "./view-switcher";
import { WorkspaceHeader, type WorkspaceHeaderModel } from "./workspace-header";
import "./islands.css";

/**
 * React islands for dist/index.html, loaded as a classic script before the vanilla modules.
 * Each mount takes a host element the vanilla app keeps (its id, hidden state, focus and events)
 * and returns an update function. Updates render synchronously, so the vanilla code can measure
 * or focus right after calling it, exactly as when it wrote the text itself.
 */
function island<Model>(render: (model: Model | null) => React.ReactNode, surface?: string) {
  const roots = new WeakMap<Element, Root>();
  return (host: Element) => {
    let root = roots.get(host);
    if (!root) {
      root = createRoot(host);
      roots.set(host, root);
      // A host that is itself the panel takes the tokens and its surface from the island.
      if (surface) host.classList.add(...surface.split(" "));
    }
    const update = (model: Model | null) => flushSync(() => root.render(render(model)));
    update(null);
    return update;
  };
}

/**
 * Tooltips, popovers and dialogs leave their island for one element at the end of <body>, which carries the
 * tokens the vanilla <body> does not have. It takes no space (its children are position: fixed) and is one
 * layer above everything the app stacks itself (its highest is 100, plus the phone sheets' own order), so an
 * island overlay is never under a panel. A native <dialog> is in the browser's top layer, above this.
 */
function portals() {
  let host = document.getElementById("compassPortals");
  if (!host) {
    host = document.createElement("div");
    host.id = "compassPortals";
    host.className = "compass-ui dark fixed top-0 left-0 z-200 size-0";
    document.body.append(host);
  }
  return host;
}
const overlays = (children: React.ReactNode) => (
  <PortalContainer value={portals()}>
    <TooltipProvider delayDuration={350}>{children}</TooltipProvider>
  </PortalContainer>
);

// The rails' surface, on the vanilla hosts #atlasSidebar and #atlasMissionBrowser (dist/atlas.css places them).
const rail = "compass-ui dark bg-sidebar text-sidebar-foreground";

const CompassUI = {
  approvalBar: island<ApprovalBarModel>(model => <ApprovalBar model={model} />),
  approvalDialog: island<ApprovalDialogModel>(model => overlays(<ApprovalDialog model={model} />)),
  reviewQueue: island<ReviewQueueModel>(model => overlays(<ReviewQueue model={model} />)),
  mapKey: island<MapKeyModel>(model => overlays(<MapKey model={model} />)),
  projectEvidence: island<ProjectEvidenceModel>(model => overlays(<ProjectEvidence model={model} />)),
  sealLab: island<SealLabModel>(model => overlays(<SealLab model={model} />)),
  missionEditor: island<MissionEditorModel>(model => overlays(<MissionEditor model={model} />)),
  missionHeader: island<MissionHeaderModel>(model => <MissionHeader model={model} />),
  header: island<WorkspaceHeaderModel>(model => overlays(<WorkspaceHeader model={model} />)),
  viewSwitcher: island<null>(() => overlays(<ViewSwitcher />)),
  projectsRail: island<ProjectsRailModel>(model => <ProjectsRail model={model} />, rail),
  missionsRail: island<MissionsRailModel>(model => <MissionsRail model={model} />, rail),
  psycheRail: island<PsycheRailModel>(model => overlays(<PsycheRail model={model} />)),
  projectionPage: island<ProjectionPageModel>(model => <ProjectionPage model={model} />),
  /** shadcn Field, Input and Textarea markup on the mission form's own native controls (form-fields.tsx). */
  formPart,
  /** shadcn Card markup on the mission inspector's own sections (card-parts.tsx). */
  cardPart,
};

declare global {
  interface Window { CompassUI: typeof CompassUI }
}
window.CompassUI = CompassUI;
