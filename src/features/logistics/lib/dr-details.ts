/**
 * Units are received only once the delivery receipt is complete: ageing and the DR reports
 * read the DR number and DR date, so a unit received without them is aged wrong.
 */
export interface DrDetails {
  drNo: string | null;
  drDate: Date | string | null;
}

/** "DR number", "DR date", "DR number and DR date", or null when both are there. */
export function missingDrDetails(details: DrDetails): string | null {
  const missing = [
    details.drNo?.trim() ? null : "DR number",
    details.drDate ? null : "DR date",
  ].filter(Boolean);
  return missing.length > 0 ? missing.join(" and ") : null;
}

/** Throws when units cannot be received yet. `nextStep` tells the user how to complete the DR. */
export function assertDrDetails(details: DrDetails, nextStep: string): void {
  const missing = missingDrDetails(details);
  if (missing) throw new Error(`Cannot receive yet: no ${missing}. ${nextStep}`);
}

export const DR_SYNC_NEXT_STEP = "Click Sync DR details on the delivery first.";
export const DR_SAP_NEXT_STEP = "Complete the DR in SAP first.";
export const DR_TRANSFER_NEXT_STEP = "The transfer needs Team Leader approval first.";
