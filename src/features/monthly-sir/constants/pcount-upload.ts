import { MONTHLY_SIR_VARIANCE_LABELS } from "@/features/monthly-sir/constants/monthly-sir";
import { IN_TRANSIT_STATUS, isInTransitLine } from "@/features/stock-audit/lib/in-transit-line";
import { isReservedLine, RESERVED_STATUS } from "@/features/stock-audit/lib/reserved-line";

const LEGACY_MATCHED_REMARK = /^P-COUNT:\s*(STK|DEF|DU)$/i;
const LEGACY_VARIANCE_REMARK = /^P-COUNT:\s*VAR$/i;
const LEGACY_FILE_STATUS = /^P-COUNT:\s*([A-Z0-9_]+)$/i;
const UNCATALOGUED_SERIAL_DESCRIPTION =
  /^Unexpected serial found during physical count \(([^)]+)\)(?:\s+P-COUNT:\s*([A-Z0-9_]+))?$/i;
const STATUS_SPECIFIC_REMARK =
  /^(?:IN FILE AND IN [A-Z0-9_]+|IN FILE NOT IN [A-Z0-9_]+|[A-Z0-9_]+ NOT IN FILE)$/;
const REMARK_FILE_STATUS = /^IN FILE (?:AND|NOT) IN ([A-Z0-9_]+)$/;
const NUMERIC_TALLY = /^\d+(?:\.0+)?$/;

const CANONICAL_REMARKS = new Set<string>(
  Object.values(MONTHLY_SIR_VARIANCE_LABELS),
);

/** For Transfer, FOR TRANSFER, and FOR_TRANSFER are the FTR inventory code. */
export function normalizePcountUploadStatus(value: string): string {
  const compact = value
    .trim()
    .toUpperCase()
    .replace(/[\s._-]+/g, " ")
    .trim();
  if (compact === "FOR TRANSFER" || compact === "TRANSFER") return "FTR";
  return value.trim().toUpperCase();
}

/**
 * Inventory status text from a P-COUNT cell (STK, DU, DEF, and the other codes).
 * A tally, a boolean, or the legacy VAR marker is not a status.
 */
export function uploadedPcountStatusText(value: string | null | undefined): string {
  if (value == null) return "";
  const status = normalizePcountUploadStatus(String(value));
  if (!status || status === "VAR" || NUMERIC_TALLY.test(status)) return "";
  return status;
}

/**
 * A P-Count value is valid when it is one of the tenant's inventory status codes.
 * Alias forms of For Transfer are accepted as FTR before that check.
 */
export function isPcountUploadStatus(
  value: string,
  allowedCodes: readonly string[],
): boolean {
  const code = normalizePcountUploadStatus(value);
  return allowedCodes.some((allowed) => allowed.toUpperCase() === code);
}

export function pcountNotesAreExplicit(notes: string | null | undefined): boolean {
  const text = notes?.trim() ?? "";
  if (!text) return false;
  return (
    STATUS_SPECIFIC_REMARK.test(text) ||
    CANONICAL_REMARKS.has(text) ||
    LEGACY_MATCHED_REMARK.test(text) ||
    LEGACY_VARIANCE_REMARK.test(text)
  );
}

/**
 * Remark for a serial that is on the uploaded file.
 * Same status at the branch: IN FILE AND IN {code}.
 * Different status, or the serial is not at the branch: IN FILE NOT IN {file status}.
 */
export function pcountRemarkForUploadedRow(input: {
  pcount: string;
  atBranch: boolean;
  systemStatus: string | null | undefined;
}): string {
  const fileStatus = normalizePcountUploadStatus(input.pcount);
  const systemStatus = input.systemStatus?.trim().toUpperCase() ?? "";
  if (input.atBranch && systemStatus && systemStatus === fileStatus) {
    return `IN FILE AND IN ${fileStatus}`;
  }
  return `IN FILE NOT IN ${fileStatus}`;
}

/** Unit is at the branch and was not on the uploaded file. In transit is DIT, not missing. */
export function pcountMissingRemark(liveStatus: string | null | undefined): string {
  const code = liveStatus?.trim().toUpperCase() ?? "";
  if (!code) return MONTHLY_SIR_VARIANCE_LABELS.missing;
  if (code === IN_TRANSIT_STATUS) return IN_TRANSIT_STATUS;
  return `${code} NOT IN FILE`;
}

/**
 * Sheet and report label for a count line.
 * Stored status remarks win. Older `P-COUNT:` notes still use the Stock labels.
 */
export function pcountDisplayRemark(input: {
  expectedInCount: boolean;
  lineStatus: string;
  varianceType?: string | null;
  notes?: string | null;
  countedStatusCode?: string | null;
}): string {
  const notes = input.notes?.trim() ?? "";
  if (isInTransitLine({ status: input.lineStatus, notes })) return IN_TRANSIT_STATUS;
  if (isReservedLine({ status: input.lineStatus, notes })) {
    const fileStatus = uploadedPcountStatusText(input.countedStatusCode);
    return fileStatus && input.lineStatus === "counted"
      ? `IN FILE NOT IN ${fileStatus}`
      : pcountMissingRemark(RESERVED_STATUS);
  }
  if (STATUS_SPECIFIC_REMARK.test(notes) || CANONICAL_REMARKS.has(notes)) {
    return notes;
  }
  if (LEGACY_MATCHED_REMARK.test(notes)) return MONTHLY_SIR_VARIANCE_LABELS.matched;
  if (LEGACY_VARIANCE_REMARK.test(notes)) {
    if (
      input.expectedInCount &&
      (input.lineStatus === "pending" || input.varianceType === "missing")
    ) {
      return MONTHLY_SIR_VARIANCE_LABELS.missing;
    }
    return MONTHLY_SIR_VARIANCE_LABELS.surplus;
  }

  const fromType = remarkForVarianceType(input.varianceType);
  if (fromType) return fromType;

  if (!input.expectedInCount && input.lineStatus !== "pending") {
    return MONTHLY_SIR_VARIANCE_LABELS.surplus;
  }

  if (
    input.expectedInCount &&
    (input.lineStatus === "counted" || input.lineStatus === "resolved")
  ) {
    return MONTHLY_SIR_VARIANCE_LABELS.matched;
  }

  return "";
}

function remarkForVarianceType(
  varianceType: string | null | undefined,
): string | null {
  if (varianceType === "missing") return MONTHLY_SIR_VARIANCE_LABELS.missing;
  if (varianceType === "surplus" || varianceType === "status_mismatch") {
    return MONTHLY_SIR_VARIANCE_LABELS.surplus;
  }
  if (varianceType === "matched") return MONTHLY_SIR_VARIANCE_LABELS.matched;
  return null;
}

function statusFromNotes(notes: string | null | undefined): string {
  const text = notes?.trim() ?? "";
  if (!text) return "";
  const legacy = LEGACY_FILE_STATUS.exec(text);
  if (legacy) return uploadedPcountStatusText(legacy[1]);
  const remark = REMARK_FILE_STATUS.exec(text);
  if (remark) return uploadedPcountStatusText(remark[1]);
  return "";
}

function statusFromVarianceDescription(description: string | null | undefined): string {
  const text = description?.trim() ?? "";
  if (!text) return "";
  const mentioned: string[] = [];
  for (const match of text.matchAll(/P-COUNT:?\s*([A-Z0-9_]+)/gi)) {
    const status = uploadedPcountStatusText(match[1]);
    if (status) mentioned.push(status);
  }
  return mentioned[mentioned.length - 1] ?? "";
}

/**
 * Uploaded inventory status for the P-COUNT column.
 * The stored file code wins. Remarks and variance text are only a fallback.
 * A numeric tally, VAR, or the live system status is not used.
 */
export function pcountFileStatus(input: {
  countedStatusCode?: string | null;
  notes?: string | null;
  varianceDescription?: string | null;
}): string {
  const stored = uploadedPcountStatusText(input.countedStatusCode);
  if (stored) return stored;
  const fromNotes = statusFromNotes(input.notes);
  if (fromNotes) return fromNotes;
  return statusFromVarianceDescription(input.varianceDescription);
}

/**
 * Counted status (STK, DU, DEF, ...) for the inventory report's result columns.
 * Blank when the unit was not found, is still pending, or its difference is not settled yet.
 * A unit scanned in the app has no file status, so a scanned match uses the system status
 * saved on the line when the count started.
 */
export function pcountResultStatus(input: {
  expectedInCount: boolean;
  lineStatus: string;
  varianceType?: string | null;
  countedStatusCode?: string | null;
  notes?: string | null;
  varianceDescription?: string | null;
  systemStatus?: string | null;
}): string {
  if (input.lineStatus !== "counted" && input.lineStatus !== "resolved") return "";
  if (input.varianceType === "missing") return "";
  const fileStatus = pcountFileStatus(input);
  if (fileStatus) return fileStatus;
  if (input.lineStatus === "counted" && input.expectedInCount) {
    return uploadedPcountStatusText(input.systemStatus);
  }
  return "";
}

/** Surplus variance text for a serial that is not in the catalog (no count line). */
export function uncataloguedSerialVarianceDescription(
  serialNo: string,
  pcount?: string | null,
): string {
  const serial = serialNo.trim();
  const status = pcount?.trim() ? normalizePcountUploadStatus(pcount) : "";
  if (!status) return `Unexpected serial found during physical count (${serial})`;
  return `Unexpected serial found during physical count (${serial}) P-COUNT: ${status}`;
}

/** Serial stored on a catalog-unknown surplus variance, if the description has one. */
export function serialFromUncataloguedVariance(
  description: string | null | undefined,
): string | null {
  if (!description) return null;
  const serialNo = UNCATALOGUED_SERIAL_DESCRIPTION.exec(description.trim())?.[1]?.trim();
  return serialNo ? serialNo : null;
}

/** File status stored on a catalog-unknown surplus variance description. */
export function pcountFromUncataloguedVariance(
  description: string | null | undefined,
): string | null {
  if (!description) return null;
  const status = UNCATALOGUED_SERIAL_DESCRIPTION.exec(description.trim())?.[2]?.trim();
  return status ? status.toUpperCase() : null;
}
