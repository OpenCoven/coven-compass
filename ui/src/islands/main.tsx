import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PortalContainer } from "@/lib/portal";
import { ApprovalBar, type ApprovalBarModel } from "./approval-bar";
import { ViewSwitcher } from "./view-switcher";
import { WorkspaceHeader, type WorkspaceHeaderModel } from "./workspace-header";
import "./islands.css";

/**
 * React islands for dist/index.html, loaded as a classic script before the vanilla modules.
 * Each mount takes a host element the vanilla app keeps (its id, hidden state, focus and events)
 * and returns an update function. Updates render synchronously, so the vanilla code can measure
 * or focus right after calling it, exactly as when it wrote the text itself.
 */
function island<Model>(render: (model: Model | null) => React.ReactNode) {
  const roots = new WeakMap<Element, Root>();
  return (host: Element) => {
    let root = roots.get(host);
    if (!root) {
      root = createRoot(host);
      roots.set(host, root);
    }
    const update = (model: Model | null) => flushSync(() => root.render(render(model)));
    update(null);
    return update;
  };
}

/**
 * Tooltips and popovers leave their island for one element at the end of <body>, which carries the
 * tokens the vanilla <body> does not have. It takes no space: its children are position: fixed.
 */
function portals() {
  let host = document.getElementById("compassPortals");
  if (!host) {
    host = document.createElement("div");
    host.id = "compassPortals";
    host.className = "compass-ui dark contents";
    document.body.append(host);
  }
  return host;
}
const overlays = (children: React.ReactNode) => (
  <PortalContainer value={portals()}>
    <TooltipProvider delayDuration={350}>{children}</TooltipProvider>
  </PortalContainer>
);

const CompassUI = {
  approvalBar: island<ApprovalBarModel>(model => <ApprovalBar model={model} />),
  header: island<WorkspaceHeaderModel>(model => overlays(<WorkspaceHeader model={model} />)),
  viewSwitcher: island<null>(() => overlays(<ViewSwitcher />)),
};

declare global {
  interface Window { CompassUI: typeof CompassUI }
}
window.CompassUI = CompassUI;
