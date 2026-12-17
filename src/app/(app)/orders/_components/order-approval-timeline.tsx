"use client";

import type { BranchOrderType } from "@prisma/client";

import {
  buildApprovalTimeline,
  type ApprovalTimelineOutcome,
  type ApprovalTimelineSource,
} from "@/features/orders/lib/order-approval-timeline";
import { orderEditLabel, type OrderEditEvent } from "@/features/orders/lib/order-edit-history";
import { cn } from "@/utils/cn";

function outcomeLabel(outcome: ApprovalTimelineOutcome): string {
  switch (outcome) {
    case "approved":
      return "Approved";
    case "rejected":
      return "Rejected";
    case "pending":
      return "Pending";
    default: {
      const _exhaustive: never = outcome;
      return _exhaustive;
    }
  }
}

function markerClass(outcome: ApprovalTimelineOutcome): string {
  switch (outcome) {
    case "approved":
      return "border-emerald-600 bg-emerald-600";
    case "rejected":
      return "border-destructive bg-destructive";
    case "pending":
      return "border-muted-foreground/60 bg-background";
    default: {
      const _exhaustive: never = outcome;
      return _exhaustive;
    }
  }
}

function formatWhen(value: string | Date | null): string | null {
  if (!value) return null;
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function OrderEditList({ edits }: { edits: readonly OrderEditEvent[] }) {
  if (edits.length === 0) return null;
  return (
    <ul className="mt-1 space-y-1">
      {edits.map((edit) => {
        const when = formatWhen(edit.at);
        return (
          <li key={edit.id} className="text-xs break-words text-muted-foreground">
            <span className="font-medium text-foreground">{orderEditLabel(edit)}</span>
            {edit.actorName ? ` · ${edit.actorName}` : ""}
            {when ? ` · ${when}` : ""}
          </li>
        );
      })}
    </ul>
  );
}

export function OrderApprovalTimeline({
  orderType,
  levels,
  edits = [],
  id,
}: {
  orderType: BranchOrderType;
  levels: readonly ApprovalTimelineSource[];
  /** Pending-order edits. Each shows under the step the order was waiting at. */
  edits?: readonly OrderEditEvent[];
  id?: string;
}) {
  const steps = buildApprovalTimeline(orderType, levels);
  const stepStatuses = new Set(steps.map((step) => step.status));
  // An edit at a status this path does not have (an older chain) still shows, after the steps.
  const unplacedEdits = edits.filter((edit) => !stepStatuses.has(edit.status));

  if (steps.length === 0) {
    return (
      <p id={id} className="text-sm text-muted-foreground">
        No approval steps for this order.
      </p>
    );
  }

  return (
    <ol id={id} className="space-y-0">
      {steps.map((step, index) => {
        const when = formatWhen(step.occurredAt);
        const last = index === steps.length - 1 && unplacedEdits.length === 0;
        return (
          <li key={step.key} className="relative pb-4 pl-6 last:pb-0">
            {last ? null : (
              <span
                aria-hidden
                className="absolute top-3.5 bottom-0 left-[6px] w-px bg-border"
              />
            )}
            <span
              aria-hidden
              className={cn(
                "absolute top-1 left-0 size-3.5 rounded-full border-2",
                markerClass(step.outcome),
              )}
            />
            <p className="text-sm font-medium break-words">{step.roleLabel}</p>
            <p className="text-xs text-muted-foreground">
              {outcomeLabel(step.outcome)}
              {step.person ? ` · ${step.person}` : ""}
              {when ? ` · ${when}` : ""}
            </p>
            {step.comment ? (
              <p className="mt-1 text-sm break-words whitespace-pre-wrap text-muted-foreground">
                {step.comment}
              </p>
            ) : null}
            <OrderEditList edits={edits.filter((edit) => edit.status === step.status)} />
          </li>
        );
      })}
      {unplacedEdits.length > 0 ? (
        <li className="relative pl-6">
          <span
            aria-hidden
            className="absolute top-1 left-0 size-3.5 rounded-full border-2 border-muted-foreground/60 bg-background"
          />
          <p className="text-sm font-medium">Edits</p>
          <OrderEditList edits={unplacedEdits} />
        </li>
      ) : null}
    </ol>
  );
}
