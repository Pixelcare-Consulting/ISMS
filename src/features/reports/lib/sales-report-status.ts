/** Shown where a sale line has no serial yet. That blank is a to-follow line. */
export const TO_FOLLOW_REPORT_LABEL = "TO-FOLLOW";

/**
 * Serial cell for Sales & Returns.
 * A missing serial is how a to-follow line is stored. The sales list already
 * prints TO-FOLLOW in that cell, so the report does too.
 */
export function salesReportSerialText(serialNo: string | null | undefined): string {
  const serial = serialNo?.trim() ?? "";
  return serial.length > 0 ? serial : TO_FOLLOW_REPORT_LABEL;
}

function isToFollowStatus(code: string, name: string): boolean {
  if (code === "FW") return true;
  const folded = name.toUpperCase();
  return folded === "TO FOLLOW" || folded === "TO-FOLLOW";
}

/**
 * Status cell for Sales & Returns.
 *
 * A stored to-follow code (FW, or the name TO FOLLOW) is shown as TO-FOLLOW.
 * A blank status with no serial is the older to-follow line that never had a
 * status saved, except a reserve sale with no serial, which is Reserve.
 * A blank status on a line that already has a serial is left blank: that is
 * not the to-follow case.
 * Returned, Replaced, Sold, Official Sold, and Reserve Sold match My Sales.
 */
export function salesReportStatusText(input: {
  statusCode: string | null | undefined;
  statusName: string | null | undefined;
  serialNo: string | null | undefined;
  atrStatus: string | null | undefined;
  hasCompletedReturn: boolean;
  replacementTransacted: boolean;
}): string {
  if (input.replacementTransacted) return "Replaced";
  const code = input.statusCode?.trim().toUpperCase() ?? "";
  const name = input.statusName?.trim() ?? "";
  if (code === "SLD" && input.hasCompletedReturn) return "Returned";
  if (code === "OFS") return "Official Sold";
  if (code === "RSV") return "Reserve Sold";
  if (code === "SLD") return "Sold";
  if (isToFollowStatus(code, name)) return TO_FOLLOW_REPORT_LABEL;
  if (name.length > 0) return name;
  if (code.length > 0) return code;

  const serial = input.serialNo?.trim() ?? "";
  const atr = input.atrStatus?.trim().toLowerCase() ?? "";
  if (serial.length > 0) return "";
  if (atr === "reserve") return "Reserve";
  return TO_FOLLOW_REPORT_LABEL;
}
