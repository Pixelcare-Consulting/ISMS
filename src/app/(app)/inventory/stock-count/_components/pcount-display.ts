const manilaDateTime = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  dateStyle: "medium",
  timeStyle: "short",
});

const manilaMonth = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  month: "long",
  year: "numeric",
});

/** Manila date and time, or null when the ISO value is missing or invalid. */
export function formatManilaDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return manilaDateTime.format(date);
}

/** Manila calendar month of an instant, or null when the ISO value is missing. */
export function formatManilaMonth(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return manilaMonth.format(date);
}

/** Line statuses that count as scanned on the session workspace. */
export const PCOUNT_SCANNED_LINE_STATUSES = new Set([
  "counted",
  "variance",
  "resolved",
]);

/**
 * Session statuses that still allow mark-recount on the workspace.
 * Matches the recount rule used by the stock-count service.
 */
export const PCOUNT_RECOUNT_SESSION_STATUSES = [
  "in_progress",
  "counting_complete",
  "variances_under_investigation",
  "pending_adjustment",
] as const;

export function csvCell(value: string): string {
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}
