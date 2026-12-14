/**
 * Purchase order number on an order line (`poNumber`).
 * Blank and whitespace are none. A value over the SAP limit is kept so the
 * approval sheet can show an error instead of cutting it off.
 */
export function linePoNumberDraft(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

export function linePoNumberOrNull(value: string | null | undefined): string | null {
  const trimmed = linePoNumberDraft(value);
  return trimmed.length > 0 ? trimmed : null;
}

/** Reads `poNumber` when the line has it. Missing until the order select returns the field. */
export function readLinePoNumber(source: object): string | null {
  const value = (source as { poNumber?: unknown }).poNumber;
  return linePoNumberOrNull(typeof value === "string" ? value : null);
}
