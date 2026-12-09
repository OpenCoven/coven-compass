import { ChevronRight } from "lucide-react";

export type ApprovalBarModel = {
  /** Who must approve, or "" when the recording names no approver. */
  approver: string;
  title: string;
  user: string;
  device: string;
};

const empty: ApprovalBarModel = { approver: "", title: "", user: "", device: "" };

/**
 * Contents of the vanilla-owned #approvalPriority button (dist/priority-approval.js keeps the button,
 * its hidden state, focus and click). IDs and text match what the QA scripts read, e.g.
 * #approvalPriorityStatus is exactly "Awaiting approval · <approver>".
 * Layout follows the width of the button itself (@container/approval in dist/priority-approval.css).
 * Type and row metrics match the vanilla strip it replaced (13px/1.3, 1px row gap, 11px identity below
 * 420px), because the map fit and the reader's scroll position are measured against its height.
 */
export function ApprovalBar({ model }: { model: ApprovalBarModel | null }) {
  const { approver, title, user, device } = model ?? empty;
  return (
    <span className="compass-ui grid w-full grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-x-2.5 gap-y-px text-[calc(13px*var(--fs,1))] leading-[1.3] @min-[420px]/approval:grid-cols-[1.5rem_minmax(0,max-content)_minmax(0,1fr)] @min-[650px]/approval:grid-cols-[1.5rem_minmax(0,max-content)_minmax(8em,1fr)_auto_1rem] landscape-strip:grid-cols-[1.5rem_minmax(0,max-content)_minmax(0,1fr)]">
      <span className="row-span-3 grid size-6 place-items-center rounded-md bg-warning/12 text-warning ring-1 ring-warning/25 ring-inset @min-[420px]/approval:row-span-2 @min-[650px]/approval:row-span-1 landscape-strip:row-span-2">
        <svg className="approval-lock size-[15px]" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M6.5 8V6a3.5 3.5 0 0 1 7 0v2" />
          <rect x="4" y="8" width="12" height="9.5" rx="2" />
          <path d="M10 12v2" />
        </svg>
      </span>
      <strong id="approvalPriorityStatus" className="truncate font-semibold text-foreground">
        Awaiting approval<span id="approvalPriorityApprover" className="font-medium text-muted-foreground">{approver ? " · " + approver : ""}</span>
      </strong>
      <span id="approvalPriorityTitle" className="truncate text-foreground/90">{title}</span>
      <span className="approval-identity flex min-w-0 gap-x-2 text-[calc(11px*var(--fs,1))] leading-[1.3] text-muted-foreground @min-[420px]/approval:col-span-2 @min-[420px]/approval:text-xs @min-[650px]/approval:col-span-1 @min-[650px]/approval:justify-end landscape-strip:col-span-2 landscape-strip:justify-start">
        <span id="approvalPriorityUser" className="truncate">{"User: " + user}</span>
        <span id="approvalPriorityDevice" className="truncate">{"Device: " + device}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-4 text-subtle transition-colors [button:hover_&]:text-foreground @max-[650px]/approval:hidden landscape-strip:hidden" />
    </span>
  );
}
