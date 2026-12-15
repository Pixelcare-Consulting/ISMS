import type { ReturnRequestStatus } from "@prisma/client";

import { isServiceDocumentTypeName } from "@/features/sales/constants/process-return";

export type ReturnReportKind = "service" | "branch";

/**
 * Service return sheet: document type is a service return/replacement, or a service center was chosen.
 * Branch return is every other request.
 */
export function isServiceReturnRequest(input: {
  documentTypeName: string | null | undefined;
  serviceCenterId: string | null | undefined;
}): boolean {
  if (input.serviceCenterId) return true;
  return isServiceDocumentTypeName(input.documentTypeName);
}

export function returnRequestStatusLabel(status: ReturnRequestStatus): string {
  switch (status) {
    case "pending_cs":
      return "Pending CS";
    case "pending_tl":
      return "Pending TL";
    case "approved":
      return "Approved";
    case "rejected":
      return "Rejected";
    case "completed":
      return "Completed";
    case "pending_sc":
      return "Pending SC";
    case "awaiting_stock":
      return "Awaiting Stock";
    case "cancelled":
      return "Cancelled";
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

export type ReplacementPick = {
  originalSerialNumberId: string | null;
  transactedAt: Date | null;
  createdAt: Date;
};

/**
 * Replacement for this original serial. Another line's replacement on the same sale is not used.
 * Legacy requests with no serial fall back to the latest replacement on the sale.
 */
export function pickLatestReplacement<T extends ReplacementPick>(
  replacements: readonly T[],
  originalSerialNumberId: string | null,
): T | null {
  const pool = originalSerialNumberId
    ? replacements.filter((row) => row.originalSerialNumberId === originalSerialNumberId)
    : replacements;
  if (pool.length === 0) return null;
  return [...pool].sort((a, b) => replacementInstant(b) - replacementInstant(a))[0] ?? null;
}

function replacementInstant(row: ReplacementPick): number {
  return (row.transactedAt ?? row.createdAt).getTime();
}

export type ReturnReportOriginal = {
  dealerName: string;
  branchName: string;
  /** SKU of the returned unit. Shown on the Branch Return sheet only. */
  skuCode: string;
  serialNo: string;
  modelPrice: string;
  invoiceDate: string;
  invoiceNo: string;
  dealerRsNo: string;
  dateReturned: string;
  status: string;
  dateCreated: string;
  createdBy: string;
  serviceApprovalCode: string;
  problemDescription: string;
  typeName: string;
  documentTypeName: string;
};

export type ReturnReportReplacement = {
  transactedDate: string;
  transactedBy: string;
  dealerName: string;
  branchName: string;
  skuCode: string;
  serialNo: string;
  amount: string;
  invoiceDate: string;
  invoiceNo: string;
};

/** Trade-in amount has no column on the request. The cell stays blank. */
const TRADE_IN_AMOUNT = "";

function sharedLead(original: ReturnReportOriginal): string[] {
  return [
    original.dealerName,
    original.branchName,
    original.serialNo,
    original.modelPrice,
    original.invoiceDate,
    original.invoiceNo,
    original.dealerRsNo,
    original.dateReturned,
    original.status,
  ];
}

function sharedTail(original: ReturnReportOriginal): string[] {
  return [
    original.dateCreated,
    original.createdBy,
    original.serviceApprovalCode,
    original.problemDescription,
    original.typeName,
    original.documentTypeName,
  ];
}

export function serviceReturnRow(original: ReturnReportOriginal, serviceCenterName: string): string[] {
  return [...sharedLead(original), ...sharedTail(original), serviceCenterName, TRADE_IN_AMOUNT];
}

export function branchReturnRow(
  original: ReturnReportOriginal,
  replacement: ReturnReportReplacement,
): string[] {
  const [dealerName, branchName, ...rest] = sharedLead(original);
  return [
    dealerName ?? "",
    branchName ?? "",
    original.skuCode,
    ...rest,
    replacement.transactedDate,
    replacement.transactedBy,
    replacement.dealerName,
    replacement.branchName,
    replacement.skuCode,
    replacement.serialNo,
    replacement.amount,
    replacement.invoiceDate,
    replacement.invoiceNo,
    ...sharedTail(original),
  ];
}

export const EMPTY_RETURN_REPLACEMENT: ReturnReportReplacement = {
  transactedDate: "",
  transactedBy: "",
  dealerName: "",
  branchName: "",
  skuCode: "",
  serialNo: "",
  amount: "",
  invoiceDate: "",
  invoiceNo: "",
};
