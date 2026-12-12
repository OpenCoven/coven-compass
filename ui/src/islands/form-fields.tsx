import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { kitParts } from "@/lib/kit-parts";

/**
 * shadcn Field, Input and Textarea on the mission form's own controls (#empty, and the success criteria editor in
 * dist/brief-policy-editor.js), through the kit parts bridge (ui/src/lib/kit-parts.tsx). The criteria errors stay
 * the polite live region they were: FieldError's role="alert" is not copied (a part never brings a role).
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
  input: <Input />,
  textarea: <Textarea />,
} as const;
export type FormPart = keyof typeof PARTS;

/** Parts that start a field: they carry the island tokens (the form also sits on the map, outside any island). */
const ROOTS = new Set<FormPart>(["field", "field-horizontal", "set"]);

/**
 * Where the page needs the part to keep its own measure: the size and text of the control it replaces. Written out
 * here so Tailwind generates them (utilities come only from the islands' sources).
 */
const SITES = {
  /* #nmName: the frame and 7px corner the page's field had, 36px × the text size and never under 44px; its type is
     the form's (dist/atlas.css). */
  "mission-name": "h-[max(44px,calc(36px*var(--fs,1)+2px))] rounded-[7px] px-3",
  /* The name and lead sections keep the space the page had between a title and its control. */
  "section-field": "gap-2.5",
  /* A section's title keeps the line height the editor sets for the form (#missionEditor), and its text can be
     selected as before. */
  "section-title": "leading-[inherit] select-text",
  /* The template name beside its Save button (.tp-save): one line, as tall as the button and with its corner. When
     the template list is full it is disabled and its placeholder is the only explanation, so it stays at full
     strength. */
  "template-name": "h-[calc(28px*var(--fs,1))] min-w-[min(100%,120px)] flex-1 rounded-[8px] px-[9px] text-[calc(12.5px*var(--fs,1))] md:text-[calc(12.5px*var(--fs,1))] disabled:opacity-100",
  /* The success criteria editor (dist/brief-policy-editor.js, dist/brief-policy.css) keeps its measure. A fieldset
     stays a block: as a flex box WebKit stretches its legend across the whole top border and erases it. A field keeps
     4px between its label and control, an input grows with the text size from 36px as it did, and the text is the
     form's. */
  "criteria-set": "block",
  "criteria-legend": "mb-0 data-[variant=legend]:text-[length:inherit]",
  "criteria-field": "min-w-0 gap-1",
  "criteria-label": "text-[length:inherit] leading-[inherit] select-text",
  "criteria-input": "h-auto min-h-9 px-[9px] py-[7px]",
  "criteria-textarea": "field-sizing-fixed min-h-9 px-[9px] py-[7px]",
  "criteria-errors": "text-[length:inherit]",
} as const;
export type FormSite = keyof typeof SITES;

/** Give a page node a form part's markup; see kitParts. */
export const formPart = kitParts("form", PARTS, SITES, ROOTS);
