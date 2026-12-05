import type { StatusColorKey } from "@/features/reason-status/constants/status-colors";
import { TRANSFER_WORKFLOW_CODE } from "@/features/logistics/constants/workflow-codes";

/** Where one serial on a transfer stands. Read-time only: derived from the line decision and the header. */
export const TRANSFER_LINE_STATUS = {
  PENDING: "PENDING",
  RECEIVED: "RECEIVED",
  REJECTED: "REJECTED",
  CANCELLED: "CANCELLED",
} as const;

export type TransferLineStatus = (typeof TRANSFER_LINE_STATUS)[keyof typeof TRANSFER_LINE_STATUS];

export const TRANSFER_LINE_STATUS_LABEL: Record<TransferLineStatus, string> = {
  PENDING: "Pending",
  RECEIVED: "Received",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
};

export const TRANSFER_LINE_STATUS_COLOR: Record<TransferLineStatus, StatusColorKey> = {
  PENDING: "amber",
  RECEIVED: "emerald",
  REJECTED: "rose",
  CANCELLED: "slate",
};

/**
 * A serial's own decision wins. An undecided serial follows the header, since a TL rejection
 * or a cancel closes the whole request without touching the line decisions.
 */
export function transferLineStatus(
  decision: string | null | undefined,
  headerCode: string,
): TransferLineStatus {
  if (decision === "accepted") return TRANSFER_LINE_STATUS.RECEIVED;
  if (decision === "rejected") return TRANSFER_LINE_STATUS.REJECTED;
  if (headerCode === TRANSFER_WORKFLOW_CODE.rejected) return TRANSFER_LINE_STATUS.REJECTED;
  if (headerCode === TRANSFER_WORKFLOW_CODE.cancelled) return TRANSFER_LINE_STATUS.CANCELLED;
  return TRANSFER_LINE_STATUS.PENDING;
}
