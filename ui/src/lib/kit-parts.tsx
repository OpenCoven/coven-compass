import type { ReactElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { cn } from "@/lib/utils";

/**
 * shadcn parts on nodes the vanilla page builds itself. The page builds some of its controls and sections as native
 * elements, rebuilds them on every change, keeps them by ID and listens to them; rendering them in React would
 * replace the nodes it holds. Parts that are markup and classes with no behaviour of their own (Field, Input, Card
 * and the like) can be given to those nodes instead: their data-slot (and orientation or variant) and their
 * classes, read from the components themselves rendered once, so they stay exactly shadcn's.
 *
 * Kept from the page on purpose: an element's own role, name and ARIA (a part never replaces an attribute the
 * element already has, and never brings a role), and its own class names (they are never merged away).
 */
const KEEP = new Set(["role", "class", "id", "for"]);

type Template = { attributes: [string, string][]; className: string };

/**
 * A function that gives a node one of `parts`: the part's attributes where the node has none of that name, and the
 * part's classes after the node's own, with a site's measure merged over them. A part in `roots` starts a piece of
 * the kit, so it also carries the island tokens (`compass-ui dark`): the page's nodes sit outside any island.
 * Applied once; a node that already carries a part of this kind is left as it is.
 */
export function kitParts<P extends string, S extends string>(kind: string, parts: Record<P, ReactElement>, sites: Record<S, string>, roots: ReadonlySet<P>) {
  const marker = "data-" + kind + "-part";
  let templates: Record<P, Template> | null = null;
  const read = () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    flushSync(() =>
      root.render(
        <>
          {Object.entries<ReactElement>(parts).map(([name, element]) => (
            <div key={name} data-part={name}>{element}</div>
          ))}
        </>,
      ),
    );
    const out = {} as Record<P, Template>;
    for (const wrap of host.querySelectorAll<HTMLElement>("[data-part]")) {
      const node = wrap.firstElementChild as HTMLElement;
      out[wrap.dataset.part as P] = {
        attributes: [...node.attributes].filter(a => !KEEP.has(a.name)).map(a => [a.name, a.value]),
        className: node.getAttribute("class") ?? "",
      };
    }
    root.unmount();
    return out;
  };
  return function apply(node: Element, part: P, site?: S) {
    if (node.hasAttribute(marker)) return node;
    templates ??= read();
    const template = templates[part];
    if (!template) throw new Error("Unknown " + kind + " part: " + part);
    for (const [name, value] of template.attributes) if (!node.hasAttribute(name)) node.setAttribute(name, value);
    node.setAttribute(marker, part);
    // Only the part's own classes are merged (the site's measure over the part's); the page's class names are
    // never dropped, even one that reads as a utility.
    const own = node.getAttribute("class");
    node.setAttribute("class", [roots.has(part) && "compass-ui dark", own, cn(template.className, site && sites[site])].filter(Boolean).join(" "));
    return node;
  };
}
