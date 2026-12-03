import type { SapCheckSummary } from "@/features/logistics/lib/sap-check-summary";

/**
 * What a list-level "Check SAP" run found across every In transit pull-out. Shared by branch
 * and service center pull-outs; client-safe so the list button can word its toast.
 */
export interface PulloutSapCheckAllResult {
  /** In transit pull-outs in the person's scope when the run started. */
  total: number;
  /** Pull-outs SAP was read for before the time budget ran out. */
  checked: number;
  /** Pull-outs that moved to Pulled out on this run. */
  pulledOutPullouts: number;
  /** Units that moved DIT → PO on this run. */
  pulledOutUnits: number;
  /** ISMS deliveries made for SAP redeliveries. */
  redeliveries: number;
  /** Units SAP has not shown on an IT or Return yet. */
  waitingUnits: number;
  /** "PO-0001: reason" for each pull-out that could not be checked. */
  failures: string[];
  /** "PO-0001: note" for cancelled documents and DRs that were not applied. */
  notes: string[];
}

/** How many failure or note lines a toast shows before "and N more". */
const TOAST_LINE_LIMIT = 3;

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

function capped(lines: readonly string[]): string[] {
  if (lines.length <= TOAST_LINE_LIMIT) return [...lines];
  return [...lines.slice(0, TOAST_LINE_LIMIT), `and ${lines.length - TOAST_LINE_LIMIT} more.`];
}

export function summarizePulloutSapCheckAll(result: PulloutSapCheckAllResult): SapCheckSummary {
  if (result.total === 0) {
    return { tone: "info", title: "No pull-outs in transit", description: "There is nothing to check in SAP." };
  }

  const found: string[] = [];
  if (result.pulledOutUnits > 0) {
    found.push(`${plural(result.pulledOutUnits, "unit")} pulled out`);
  }
  if (result.pulledOutPullouts > 0) {
    found.push(`${plural(result.pulledOutPullouts, "pull-out")} now Pulled out`);
  }
  if (result.redeliveries > 0) {
    found.push(`${plural(result.redeliveries, "redelivery", "redeliveries")} brought in`);
  }

  const details: string[] = [];
  if (found.length > 0) details.push(`${found.join(", ")}.`);
  if (result.waitingUnits > 0) details.push(`${plural(result.waitingUnits, "unit")} not in SAP yet.`);
  const left = result.total - result.checked;
  if (left > 0) details.push(`${plural(left, "pull-out")} not checked in time. Run Check SAP again.`);
  details.push(...capped([...result.failures, ...result.notes]));

  const title = `Checked ${plural(result.checked, "pull-out")} in SAP`;
  const tone = result.failures.length > 0 || left > 0 ? "warning" : found.length > 0 ? "success" : "info";
  return {
    tone,
    title: found.length === 0 && tone === "info" ? `${title}: nothing new` : title,
    description: details.join(" ") || undefined,
  };
}
