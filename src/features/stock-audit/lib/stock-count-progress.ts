import { isInTransitLine } from "@/features/stock-audit/lib/in-transit-line";
import { isUncountedReservedLine } from "@/features/stock-audit/lib/reserved-line";

/** Count-line statuses that finish an expected serial for progress. */
const COUNTED_LINE_STATUSES = new Set(["counted", "variance", "resolved"]);

export type StockCountProgressLine = {
  expectedInCount: boolean;
  status: string;
  notes?: string | null;
};

export type StockCountProgress = {
  /** Expected lines. This is the progress denominator. */
  expectedCount: number;
  /** Expected lines whose status is counted, variance, or resolved. */
  countedCount: number;
  /** 0–100. Zero when there are no expected lines. */
  percent: number;
  /** Counted lines that were not on the expected list. */
  surplusCount: number;
  /** Expected lines still waiting to be counted. */
  pendingCount: number;
};

function isCountedStatus(status: string): boolean {
  return COUNTED_LINE_STATUSES.has(status);
}

/**
 * Progress uses expected lines only.
 * Surplus scans are reported separately and never change the percentage.
 * Uncounted in-transit (DIT) and reserved (RSV) units are left out: nobody has to count them.
 * An empty session, or a session with only surplus lines, is 0% (no division).
 */
export function stockCountProgress(
  lines: readonly StockCountProgressLine[],
): StockCountProgress {
  let expectedCount = 0;
  let countedCount = 0;
  let surplusCount = 0;
  let pendingCount = 0;

  for (const line of lines) {
    const tagged = { status: line.status, notes: line.notes ?? null };
    if (isInTransitLine(tagged) || isUncountedReservedLine(tagged)) continue;
    if (line.expectedInCount) {
      expectedCount += 1;
      if (line.status === "pending") pendingCount += 1;
      else if (isCountedStatus(line.status)) countedCount += 1;
      continue;
    }
    if (isCountedStatus(line.status)) surplusCount += 1;
  }

  const percent =
    expectedCount === 0 ? 0 : Math.round((countedCount / expectedCount) * 100);

  return {
    expectedCount,
    countedCount,
    percent,
    surplusCount,
    pendingCount,
  };
}
