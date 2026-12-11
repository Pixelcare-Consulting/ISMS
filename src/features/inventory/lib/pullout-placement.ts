import type { CurrentPlacement } from "@/features/inventory/services/serial-placement";

// Pure and Prisma-free: the SAP follow planner that uses these is also bundled for the browser.

/** Serials on a sent pull-out, by the kind of place that sent them. */
export interface SentOnPullout {
  branch: ReadonlySet<string>;
  service_center: ReadonlySet<string>;
}

export const NOTHING_SENT_ON_PULLOUT: SentOnPullout = { branch: new Set(), service_center: new Set() };

/**
 * Whether a branch or service-center row is only what a pull-out left behind: PO, or still
 * DIT because Check SAP has not run. SAP already moved the unit to a warehouse, so a later
 * delivery of the serial replaces the row, wherever it goes.
 */
export function isLeftByPullout(row: CurrentPlacement, sent: SentOnPullout): boolean {
  if (row.table === "warehouse") return false;
  if (row.statusCode === "PO") return true;
  return row.statusCode === "DIT" && sent[row.table].has(row.serialNumberId);
}
