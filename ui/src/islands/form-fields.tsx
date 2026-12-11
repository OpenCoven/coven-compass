import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupText } from "@/components/ui/input-group";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/**
 * shadcn Field, Input and Textarea on the mission form's own controls (#empty, and the success criteria editor in
 * dist/brief-policy-editor.js). Those controls are native elements the vanilla code builds and rebuilds on every
 * change, keeps by ID and listens to; rendering them in React would replace the nodes it holds. These shadcn parts
 * are markup and classes with no behaviour of their own, so the vanilla code keeps its nodes and this module gives
 * each one the part's markup: its data-slot (and orientation or variant) and its classes, read from the components
 * themselves rendered once, so they stay exactly shadcn's.
 *
 * Kept from the page on purpose: an element's own role, name and ARIA (a part never replaces an attribute the
 * element already has), and the criteria errors' polite live region (FieldError's role="alert" is not copied: the
 * errors are announced as they were).
 */
const PARTS = {
  field: <Field />,
  "field-horizontal": <Field orientation="horizontal" />,
  label: <FieldLabel />,
  title: <FieldTitle />,
  description: <FieldDescription />,
  error: <FieldError>x</FieldError>,
  set: <FieldSet />,
  legend: <FieldLegend />,
  "legend-label": <FieldLegend variant="label" />,
  input: <Input />,
  textarea: <Textarea />,
  "input-group": <InputGroup />,
  "input-group-addon-end": <InputGroupAddon align="inline-end" />,
  "input-group-text": <InputGroupText />,
} as const;
export type FormPart = keyof typeof PARTS;

/** Attributes a part brings but the page keeps for itself. */
const KEEP = new Set(["role", "class", "id", "for"]);
/** Parts that start a field: they carry the island tokens (the form also sits on the map, outside any island). */
const ROOTS = new Set<FormPart>(["field", "field-horizontal", "set"]);

/**
 * Where the page needs the part to keep its own measure: the size and text of the control it replaces. Written out
 * here so Tailwind generates them (utilities come only from the islands' sources).
 */
const SITES = {
  /* #nmName: the 44px frame and 7px corner the page's field had; its type is the form's (dist/atlas.css). */
  "mission-name": "h-11 rounded-[7px] px-3",
  /* The name and lead sections keep the space the page had between a title and its control. */
  "section-field": "gap-2.5",
  /* A section's title keeps the line height the editor sets for the form (#missionEditor). */
  "section-title": "leading-[inherit]",
  /* The template name beside its Save button (.tp-save): one line, as tall as the button. */
  "template-name": "h-[calc(28px*var(--fs,1))] min-w-[min(100%,120px)] flex-1 px-[9px] text-[calc(12.5px*var(--fs,1))] md:text-[calc(12.5px*var(--fs,1))]",
} as const;
export type FormSite = keyof typeof SITES;

type Template = { attributes: [string, string][]; className: string };
let templates: Record<FormPart, Template> | null = null;

function read(): Record<FormPart, Template> {
  const host = document.createElement("div");
  const root = createRoot(host);
  flushSync(() =>
    root.render(
      <>
        {Object.entries(PARTS).map(([name, element]) => (
          <div key={name} data-part={name}>{element}</div>
        ))}
      </>,
    ),
  );
  const out = {} as Record<FormPart, Template>;
  for (const wrap of host.querySelectorAll<HTMLElement>("[data-part]")) {
    const node = wrap.firstElementChild as HTMLElement;
    out[wrap.dataset.part as FormPart] = {
      attributes: [...node.attributes].filter(a => !KEEP.has(a.name)).map(a => [a.name, a.value]),
      className: node.getAttribute("class") ?? "",
    };
  }
  root.unmount();
  return out;
}

/**
 * Give `node` the markup of a shadcn part: the part's attributes where the node has none of that name, and the
 * part's classes after the node's own. Applied once; a node that already carries a part is left as it is.
 */
export function formPart(node: Element, part: FormPart, site?: FormSite) {
  if (node.hasAttribute("data-form-part")) return node;
  templates ??= read();
  const template = templates[part];
  if (!template) throw new Error("Unknown form part: " + part);
  for (const [name, value] of template.attributes) if (!node.hasAttribute(name)) node.setAttribute(name, value);
  node.setAttribute("data-form-part", part);
  node.setAttribute("class", cn(ROOTS.has(part) && "compass-ui dark", node.getAttribute("class"), template.className, site && SITES[site]));
  return node;
}
