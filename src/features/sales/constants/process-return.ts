/**
 * Document Type name prefixes that route to Service Returns + unlock Process Return service extras.
 * Prefix match so "Service Return w/ Problem Description" counts too.
 */
export const SERVICE_DOCUMENT_TYPE_NAMES = [
  "service return",
  "service replacement",
] as const;

/** Document Type names that wait for Team Leader approval. */
export const DEALER_INITIATED_DOCUMENT_TYPE_NAMES = [
  "dealer initiated return",
  "dealer initiated returns",
  "dealer initiated replacement",
  "dealer initiated replacements",
] as const;

/** Document Type names that unlock Service Return extras (case-insensitive). */
export function isServiceDocumentTypeName(
  name: string | null | undefined,
): boolean {
  const normalized = name?.trim().toLowerCase() ?? "";
  return SERVICE_DOCUMENT_TYPE_NAMES.some((prefix) =>
    normalized.startsWith(prefix),
  );
}

/** Dealer Initiated Return / Replacement — the request opens at pending_tl. */
export function isDealerInitiatedDocumentTypeName(
  name: string | null | undefined,
): boolean {
  const normalized = name?.trim().toLowerCase() ?? "";
  return (DEALER_INITIATED_DOCUMENT_TYPE_NAMES as readonly string[]).includes(
    normalized,
  );
}

/**
 * Document Type indicates Replacement (e.g. BRANCH REPLACEMENT).
 * Checked before Return so names containing both prefer Replacement.
 */
export function isReplacementDocumentTypeName(
  name: string | null | undefined,
): boolean {
  const normalized = name?.trim().toLowerCase() ?? "";
  return normalized.includes("replacement");
}

/**
 * Document Type indicates Return (e.g. BRANCH RETURN), not Replacement.
 */
export function isReturnDocumentTypeName(
  name: string | null | undefined,
): boolean {
  const normalized = name?.trim().toLowerCase() ?? "";
  if (!normalized || normalized.includes("replacement")) return false;
  return normalized.includes("return");
}

/**
 * A Service Replacement needs the model and the customer / dealer branch the new unit goes to.
 * Returns the first missing field's message, or null. Shared by the dialog and the server.
 */
export function missingServiceReplacementField(input: {
  serviceModelId?: string | null;
  customerDealerBranch?: string | null;
}): string | null {
  if (!input.serviceModelId?.trim()) return "Model is required for a replacement";
  if (!input.customerDealerBranch?.trim()) {
    return "Customer Name / Dealer Branch is required for a replacement";
  }
  return null;
}

/** @deprecated Prefer {@link isServiceDocumentTypeName}. */
export function isServiceReturnDocumentTypeName(
  name: string | null | undefined,
): boolean {
  return isServiceDocumentTypeName(name);
}

export const RETURN_STOCK_STATUS_OPTIONS = [
  { value: "STK", label: "STK — Stock" },
  { value: "DEF", label: "DEF — Defective" },
] as const;

export type ReturnStockStatusValue =
  (typeof RETURN_STOCK_STATUS_OPTIONS)[number]["value"];

/** Warranty Status choices, stored in the return request's `classification` column. */
export const RETURN_WARRANTY_STATUS_OPTIONS = [
  "In-Warranty",
  "Out Warranty",
  "Void Warranty",
  "Goodwill",
  "Others",
] as const;

/** Inventory Type choices, stored in the return request's `inventory_type` column; printed on the ODRF. */
export const RETURN_INVENTORY_TYPE_OPTIONS = [
  { value: "CLASS_A", label: "Class A" },
  { value: "CLASS_B", label: "Class B" },
  { value: "CLASS_C", label: "Class C" },
] as const;

export type ReturnInventoryTypeValue =
  (typeof RETURN_INVENTORY_TYPE_OPTIONS)[number]["value"];

export const RETURN_INVENTORY_TYPE_VALUES = RETURN_INVENTORY_TYPE_OPTIONS.map(
  (opt) => opt.value,
) as [ReturnInventoryTypeValue, ...ReturnInventoryTypeValue[]];

/** Title Case label of a stored Inventory Type, or null when unknown. */
export function returnInventoryTypeLabel(
  value: string | null | undefined,
): string | null {
  return RETURN_INVENTORY_TYPE_OPTIONS.find((opt) => opt.value === value)?.label ?? null;
}

export const RETURN_NATURE_OF_TRANSACTION_OPTIONS = [
  "Return",
  "Replacement",
  "Repair",
  "Exchange",
  "Trade In",
  "Other",
] as const;

export const ATR_ODRF_STORAGE_PREFIX = "returns-atr-odrf";

export function buildAtrOdrfPdfPath(input: {
  tenantId: string;
  returnRequestId: string;
}): string {
  return `${ATR_ODRF_STORAGE_PREFIX}/tenants/${input.tenantId}/returns/${input.returnRequestId}/atr-odrf.pdf`;
}

/** A cancelled request's ATR/ODRF is void: the list hides the link and the download routes refuse it. */
export function isAtrOdrfDownloadable(request: {
  status: string;
  atrOdrfPdfPath?: string | null;
}): boolean {
  return Boolean(request.atrOdrfPdfPath) && request.status !== "cancelled";
}

export function atrOdrfDownloadUrl(returnRequestId: string): string {
  return `/api/returns/${encodeURIComponent(returnRequestId)}/atr-odrf`;
}
