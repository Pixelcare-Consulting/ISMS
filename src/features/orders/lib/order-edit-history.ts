import type { BranchOrderStatus, BranchOrderType } from "@prisma/client";

import {
  BRANCH_ORDER_STATUS_LABELS,
  BRANCH_ORDER_TYPE_LABELS,
} from "@/features/orders/constants/order-status";

/**
 * Line edits made while an order waits for approval, read back from the audit log
 * (`order.created` / `order.updated`). Edits of a draft are left out: the draft was not
 * submitted yet. Old rows have no `fromType`, so the type before an edit is the type
 * the previous row recorded.
 */

export const ORDER_EDIT_AUDIT_ACTIONS = ["order.created", "order.updated"] as const;

export interface OrderEditAuditRow {
  action: string;
  createdAt: Date;
  metadata: unknown;
  user: { name: string | null; email: string } | null;
}

export interface OrderEditEvent {
  id: string;
  /** ISO time of the save. */
  at: string;
  actorName: string | null;
  /** Status the order had when it was edited. */
  status: BranchOrderStatus;
  /** Both set only when this edit changed the order type. */
  fromType: BranchOrderType | null;
  toType: BranchOrderType | null;
}

const ORDER_TYPES = new Set<string>(Object.keys(BRANCH_ORDER_TYPE_LABELS));
const ORDER_STATUSES = new Set<string>(Object.keys(BRANCH_ORDER_STATUS_LABELS));

function readRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readType(value: unknown): BranchOrderType | null {
  return typeof value === "string" && ORDER_TYPES.has(value) ? (value as BranchOrderType) : null;
}

function readStatus(value: unknown): BranchOrderStatus | null {
  return typeof value === "string" && ORDER_STATUSES.has(value)
    ? (value as BranchOrderStatus)
    : null;
}

function actorName(user: OrderEditAuditRow["user"]): string | null {
  return user?.name?.trim() || user?.email?.trim() || null;
}

/** Edit events of one order, oldest first. Rows of other actions are ignored. */
export function orderEditsFromAudit(rows: readonly OrderEditAuditRow[]): OrderEditEvent[] {
  const sorted = [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const events: OrderEditEvent[] = [];
  let previousType: BranchOrderType | null = null;

  sorted.forEach((row, index) => {
    const metadata = readRecord(row.metadata);
    const toType = readType(metadata?.orderType);
    if (row.action === "order.updated") {
      const status = readStatus(metadata?.from);
      const fromType = readType(metadata?.fromType) ?? previousType;
      if (status && status !== "draft") {
        const changed = fromType !== null && toType !== null && fromType !== toType;
        events.push({
          id: `edit-${index}-${row.createdAt.getTime()}`,
          at: row.createdAt.toISOString(),
          actorName: actorName(row.user),
          status,
          fromType: changed ? fromType : null,
          toType: changed ? toType : null,
        });
      }
    }
    if (toType) previousType = toType;
  });

  return events;
}

interface HistoryEntry {
  id: string;
  label: string;
  actor?: string | null;
  at: string;
  note?: string | null;
}

/**
 * Adds the edits to a record page's approval history and puts everything in time order.
 * Entries at the same time keep their order, so Created stays first.
 */
export function withOrderEdits<T extends HistoryEntry>(
  items: readonly T[],
  edits: readonly OrderEditEvent[],
): (T | HistoryEntry)[] {
  const editItems: HistoryEntry[] = edits.map((edit) => ({
    id: edit.id,
    label: orderEditLabel(edit),
    actor: edit.actorName,
    at: edit.at,
  }));
  return [...items, ...editItems].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** "Edited", or "Edited · Manual → Special" when the edit changed the order type. */
export function orderEditLabel(event: Pick<OrderEditEvent, "fromType" | "toType">): string {
  if (!event.fromType || !event.toType) return "Edited";
  return `Edited · ${BRANCH_ORDER_TYPE_LABELS[event.fromType]} → ${BRANCH_ORDER_TYPE_LABELS[event.toType]}`;
}
