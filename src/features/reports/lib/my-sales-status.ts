/**
 * My Sales status text.
 *
 * A transacted replacement wins, including when that same line also has a
 * completed return. Returned is only a sold line (SLD) with a completed return
 * and no transacted replacement. Otherwise the frozen line code is used:
 * OFS Official Sold, OFD Official Delete, RSV Reserve Sold, SLD Sold. Any other code is shown as-is.
 */
export function mySalesStatusText(input: {
  statusCode: string | null | undefined;
  hasCompletedReturn: boolean;
  replacementTransacted: boolean;
}): string {
  if (input.replacementTransacted) return "Replaced";
  const code = input.statusCode?.trim().toUpperCase() ?? "";
  if (code === "SLD" && input.hasCompletedReturn) return "Returned";
  if (code === "OFS") return "Official Sold";
  if (code === "OFD") return "Official Delete";
  if (code === "RSV") return "Reserve Sold";
  if (code === "SLD") return "Sold";
  return code;
}
