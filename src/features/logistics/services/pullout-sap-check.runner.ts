import { PULLOUT_WORKFLOW_CODE } from "@/features/logistics/constants/workflow-codes";
import type { PulloutSapCheckAllResult } from "@/features/logistics/lib/pullout-sap-check-all";
import {
  formatPulloutSapDoc,
  planPulloutLinks,
  planPulloutRedeliveries,
  pulloutFullyInSap,
  type PulloutCheckLine,
  type PulloutLinkPlan,
  type PulloutSapCheckResult,
  type PulloutSapDocument,
  type RedeliveryPlan,
} from "@/features/logistics/lib/pullout-sap-document";
import {
  planPulloutDetailWrites,
  pulloutDetailUdfValues,
  type PulloutLineDetails,
} from "@/features/logistics/lib/pullout-sap-details";
import { postingError } from "@/features/logistics/services/posting-support";
import { writePulloutDetailsToSap } from "@/features/logistics/services/pullout-sap-details.service";
import {
  findPulloutSapDocuments,
  findSapRedeliveries,
} from "@/features/logistics/services/pullout-sap-document.service";
import { reasonStatusService } from "@/features/reason-status/services/reason-status.service";
import { sapServiceLayerService } from "@/features/sap/services/sap-service-layer.service";
import type { SapServiceLayerCredentials } from "@/features/sap/types/sap-service-layer";
import { logger } from "@/lib/shared/logger";

/**
 * "Check SAP" on a sent pull-out, shared by branch and service center pull-outs. SAP users
 * create the IT or Return by hand with the pull-out number in the row UDF; this finds them,
 * links each unit (DIT → PO, header Pulled out once every unit is in SAP), then follows any
 * DR that redelivers a pulled-out unit. Each pull-out kind supplies its own ledger writes.
 * Runs when a person asks, or on the schedule set in Settings → SAP integration.
 */

const NOT_CONNECTED =
  "SAP is not connected, so the pull-out cannot be checked. Ask an admin to set up the Service Layer in Settings.";

export const PULLOUT_SAP_CHECK_CLAIM_LOST = "One or more units changed in ISMS while SAP was checked. Check again.";

/** A sent pull-out as Check SAP needs it, from either ledger. */
export interface PulloutSapCheckSubject {
  id: string;
  pulloutNo: string;
  /** Pull-out workflow code of the header now. */
  status: string;
  /** The branch or service center the pull-out left. */
  placeId: string;
  lines: PulloutCheckLine[];
  /** DocEntries of the Returns already linked to its lines. */
  linkedReturnEntries: number[];
}

export type PulloutRedeliveryTarget = RedeliveryPlan["deliveries"][number];
export type PulloutRedeliveryApplied = PulloutSapCheckResult["redeliveries"][number];

/** The writes that differ between branch and service center pull-outs. */
export interface PulloutSapCheckLedger {
  /** "branch" or "service center", for skip reasons. */
  placeNoun: string;
  unknownPlaceReason?: (code: string) => string;
  /** Links, DIT → PO and (when `finishHeader`) In transit → Pulled out, in one transaction. */
  applyLinks(plan: PulloutLinkPlan, finishHeader: boolean): Promise<void>;
  /** Place ids for the `CostingCode2` values on redelivery lines. */
  placeIdsBySapCode(codes: string[]): Promise<Map<string, string>>;
  /** DRs another ISMS document already applied, left out of this check. */
  appliedDrEntries(docEntries: number[]): Promise<Set<number>>;
  /** One redelivery DR, in one transaction: a delivery at the place, units PO → DIT. */
  applyRedelivery(redelivery: PulloutRedeliveryTarget): Promise<PulloutRedeliveryApplied>;
  /** Each unit's saved pull-out details, by serial number id. */
  loadLineDetails(): Promise<Map<string, PulloutLineDetails>>;
}

export async function pulloutSapCheckCodeIds(tenantId: string): Promise<{ DIT: string; PO: string }> {
  const [dit, po] = await Promise.all([
    reasonStatusService.requireCodeId(tenantId, "inventory_system", "DIT"),
    reasonStatusService.requireCodeId(tenantId, "inventory_system", "PO"),
  ]);
  return { DIT: dit, PO: po };
}

export async function runPulloutSapCheck(
  tenantId: string,
  subject: PulloutSapCheckSubject,
  ledger: PulloutSapCheckLedger,
): Promise<PulloutSapCheckResult> {
  const creds = await sapServiceLayerService.getCredentials(tenantId);
  if (!creds) throw new Error(NOT_CONNECTED);

  const documents = await findPulloutSapDocuments(creds, subject.pulloutNo);
  const linkPlan = planPulloutLinks({ pulloutNo: subject.pulloutNo, lines: subject.lines, documents });
  const notes = linkPlan.cancelledDocs.map(
    (doc) => `${formatPulloutSapDoc(doc.type, doc.docNum)} is cancelled in SAP, so it was not used`,
  );

  // Units that are PO once the links apply: already PO, or moving from DIT now.
  const movingToPo = new Set(linkPlan.pullOutIds);
  const pulledOut = subject.lines.filter(
    (line) => !line.redelivered && (line.inventoryCode === "PO" || movingToPo.has(line.serialNumberId)),
  );
  const returnDocEntries = [
    ...documents.filter((doc) => doc.type === "RETURN" && !doc.cancelled).map((doc) => doc.docEntry),
    ...subject.linkedReturnEntries,
  ];
  const redeliveries =
    pulledOut.length > 0 ? await findSapRedeliveries(creds, subject.pulloutNo, returnDocEntries) : [];

  const finishHeader =
    subject.status === PULLOUT_WORKFLOW_CODE.in_transit && pulloutFullyInSap(subject.lines, linkPlan);
  if (linkPlan.links.length > 0 || linkPlan.pullOutIds.length > 0 || finishHeader) {
    try {
      await ledger.applyLinks(linkPlan, finishHeader);
    } catch (error) {
      throw postingError(error, "Failed to save what SAP shows for this pull-out");
    }
  }

  notes.push(...(await syncPulloutDetailsToSap(tenantId, creds, subject, ledger, documents)));

  const codes = [
    ...new Set(redeliveries.flatMap((dr) => dr.lines.map((line) => line.branchCode)).filter(Boolean)),
  ];
  const [placeIdBySapCode, applied] = await Promise.all([
    codes.length > 0 ? ledger.placeIdsBySapCode(codes) : new Map<string, string>(),
    redeliveries.length > 0
      ? ledger.appliedDrEntries(redeliveries.map((dr) => dr.docEntry))
      : new Set<number>(),
  ]);
  const plan = planPulloutRedeliveries({
    pulloutNo: subject.pulloutNo,
    pulloutPlaceId: subject.placeId,
    pulledOut,
    returnDocEntries,
    redeliveries: redeliveries.filter((dr) => !applied.has(dr.docEntry)),
    placeIdBySapCode,
    placeNoun: ledger.placeNoun,
    unknownPlaceReason: ledger.unknownPlaceReason,
  });
  notes.push(...plan.skipped.map((skip) => skip.reason));

  const made: PulloutSapCheckResult["redeliveries"] = [];
  for (const redelivery of plan.deliveries) {
    try {
      made.push(await ledger.applyRedelivery(redelivery));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      logger.warn(
        { tenantId, pulloutId: subject.id, drDocEntry: redelivery.dr.docEntry, err: message },
        "pullout sap check: redelivery not applied",
      );
      notes.push(`DR ${redelivery.dr.displayNo} was not applied: ${message}`);
    }
  }

  return {
    id: subject.id,
    linkedDocuments: linkPlan.links.map(({ doc }) => formatPulloutSapDoc(doc.type, doc.docNum)),
    linkedCount: linkPlan.links.reduce((sum, link) => sum + link.serialNumberIds.length, 0),
    pulledOutCount: linkPlan.pullOutIds.length,
    redeliveries: made,
    waitingCount: linkPlan.waitingSerialNos.length,
    headerPulledOut: finishHeader,
    notes,
  };
}

/**
 * Copies each unit's pull-out details onto its IT/Return row. Best effort, after the links
 * are saved: what fails becomes a note, and the next check retries rows still different.
 */
async function syncPulloutDetailsToSap(
  tenantId: string,
  creds: SapServiceLayerCredentials,
  subject: PulloutSapCheckSubject,
  ledger: PulloutSapCheckLedger,
  documents: readonly PulloutSapDocument[],
): Promise<string[]> {
  if (!documents.some((doc) => !doc.cancelled)) return [];
  try {
    const detailsById = await ledger.loadLineDetails();
    const valuesBySerialNo = new Map(
      subject.lines.flatMap((line) => {
        const details = detailsById.get(line.serialNumberId);
        return details ? [[line.serialNo.trim().toUpperCase(), pulloutDetailUdfValues(details)] as const] : [];
      }),
    );
    const plan = planPulloutDetailWrites({ pulloutNo: subject.pulloutNo, documents, valuesBySerialNo });
    const written = await writePulloutDetailsToSap(creds, plan.writes, { tenantId, pulloutId: subject.id });
    if (written.writtenRows > 0) {
      logger.info(
        { tenantId, pulloutId: subject.id, rows: written.writtenRows },
        "pullout sap check: details written to SAP",
      );
    }
    return [...plan.notes, ...written.notes];
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    logger.warn({ tenantId, pulloutId: subject.id, err: message }, "pullout sap check: details not written");
    return [`Pull-out details were not written to SAP: ${message}`];
  }
}

/** Leaves room under the server action timeout for the response. */
const CHECK_ALL_BUDGET_MS = 45_000;

/**
 * List-level "Check SAP": runs the per-pull-out check on each In transit pull-out, oldest
 * first, one at a time (one Service Layer session). One pull-out failing does not stop the
 * rest; stops starting new ones once the time budget is spent and reports how many are left.
 */
export async function runPulloutSapCheckAll(
  tenantId: string,
  pullouts: readonly { id: string; pulloutNo: string }[],
  checkOne: (pulloutId: string) => Promise<PulloutSapCheckResult>,
  options?: { budgetMs?: number },
): Promise<PulloutSapCheckAllResult> {
  const result: PulloutSapCheckAllResult = {
    total: pullouts.length,
    checked: 0,
    pulledOutPullouts: 0,
    pulledOutUnits: 0,
    redeliveries: 0,
    waitingUnits: 0,
    failures: [],
    notes: [],
  };
  if (pullouts.length === 0) return result;
  if (!(await sapServiceLayerService.getCredentials(tenantId))) throw new Error(NOT_CONNECTED);

  const deadline = Date.now() + (options?.budgetMs ?? CHECK_ALL_BUDGET_MS);
  for (const pullout of pullouts) {
    if (Date.now() >= deadline) break;
    result.checked += 1;
    try {
      const one = await checkOne(pullout.id);
      result.pulledOutUnits += one.pulledOutCount;
      result.redeliveries += one.redeliveries.length;
      result.waitingUnits += one.waitingCount;
      if (one.headerPulledOut) result.pulledOutPullouts += 1;
      result.notes.push(...one.notes.map((note) => `${pullout.pulloutNo}: ${note}`));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      logger.warn({ tenantId, pulloutId: pullout.id, err: message }, "pullout sap check all: pull-out not checked");
      result.failures.push(`${pullout.pulloutNo}: ${message}`);
    }
  }
  return result;
}

/** Where a list-level run that ran out of time carries on: the last pull-out it checked. */
export type PulloutCheckCursor = {
  createdAt: string;
  id: string;
};

export interface PulloutCheckPage {
  result: PulloutSapCheckAllResult;
  /** Every pull-out in the list was checked. */
  finished: boolean;
  /** When not finished: the next run starts after this one (null = from the start). */
  resumeAfter: PulloutCheckCursor | null;
}

export interface PulloutCheckPageOptions {
  /** Start after this pull-out (a scheduled run carrying on). */
  after?: PulloutCheckCursor | null;
  budgetMs?: number;
}

/** In transit pull-outs, oldest first, after `after`: the order a list-level run checks them. */
export function pulloutCheckOrder(after: PulloutCheckCursor | null | undefined) {
  const createdAt = after ? new Date(after.createdAt) : null;
  return {
    where:
      after && createdAt
        ? { OR: [{ createdAt: { gt: createdAt } }, { createdAt, id: { gt: after.id } }] }
        : {},
    orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }],
  };
}

/** `runPulloutSapCheckAll`, plus where to carry on when the budget ran out. */
export async function runPulloutSapCheckPage(
  tenantId: string,
  pullouts: readonly { id: string; pulloutNo: string; createdAt: Date }[],
  checkOne: (pulloutId: string) => Promise<PulloutSapCheckResult>,
  options?: PulloutCheckPageOptions,
): Promise<PulloutCheckPage> {
  const result = await runPulloutSapCheckAll(tenantId, pullouts, checkOne, { budgetMs: options?.budgetMs });
  if (result.checked >= result.total) return { result, finished: true, resumeAfter: null };
  const last = result.checked > 0 ? pullouts[result.checked - 1] : undefined;
  return {
    result,
    finished: false,
    resumeAfter: last ? { createdAt: last.createdAt.toISOString(), id: last.id } : (options?.after ?? null),
  };
}
