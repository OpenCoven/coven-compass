import { useLayoutEffect, useRef } from "react";

/** A host for a node the vanilla app built. React never reconciles what it did not create. */
export function Slot({ id, className, node }: { id?: string; className?: string; node: HTMLElement | null }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (node) host.current?.replaceChildren(node);
    else host.current?.replaceChildren();
  }, [node]);
  return <div id={id} className={className} ref={host} />;
}
