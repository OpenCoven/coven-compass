import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { ApprovalBar, type ApprovalBarModel } from "./approval-bar";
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

const CompassUI = {
  approvalBar: island<ApprovalBarModel>(model => <ApprovalBar model={model} />),
};

declare global {
  interface Window { CompassUI: typeof CompassUI }
}
window.CompassUI = CompassUI;
