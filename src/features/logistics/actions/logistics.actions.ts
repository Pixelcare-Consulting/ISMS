"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { auditService } from "@/features/audit/services/audit.service";
import {
  LOGISTICS_CREATE,
  LOGISTICS_DELIVERY_DISPATCH,
  LOGISTICS_DELIVERY_REMARKS,
  DELIVERY_RECEIVE_PERMISSIONS,
  LOGISTICS_DELIVERY_RETURN_APPROVE,
  LOGISTICS_DELIVERY_RETURN_REQUEST,
  LOGISTICS_DELIVERY_TRANSFER_APPROVE,
  LOGISTICS_DELIVERY_TRANSFER_CREATE,
  LOGISTICS_DELIVERY_TRANSFER_RECEIVE,
  LOGISTICS_MANAGE,
  LOGISTICS_PAGE_PERMISSIONS,
  PULLOUT_APPROVE_PERMISSIONS,
  PULLOUT_CREATE_PERMISSIONS,
  PULLOUT_MANAGE_PERMISSIONS,
  PULLOUTS_VIEW,
  SAP_CHECK_PERMISSIONS,
  TRANSFER_PAGE_APPROVE_PERMISSIONS,
  TRANSFER_PAGE_CREATE_PERMISSIONS,
  TRANSFER_PAGE_RECEIVE_PERMISSIONS,
  TRANSFERS_PAGE_PERMISSIONS,
} from "@/features/logistics/constants/logistics-permissions";
import { logisticsRepository } from "@/features/logistics/repositories/logistics.repository";
import { deliveryPostingService } from "@/features/logistics/services/delivery-posting.service";
import { runSapCopyToFollow, syncDeliveryDrDetails } from "@/features/logistics/services/sap-copy-to-follow.service";
import { closeOrderClosedInSap } from "@/features/logistics/services/sap-closed-order.service";
import {
  deliveryReturnCancelNoteSchema,
  deliveryReturnDecisionSchema,
  deliveryReturnReasonSchema,
  deliveryReturnUnitsSchema,
  deliveryReturnService,
  type DeliveryReturnDetail,
} from "@/features/logistics/services/delivery-return.service";
import {
  deliveryTransferService,
  type DeliveryTransferDraft,
} from "@/features/logistics/services/delivery-transfer.service";
import {
  EMPTY_PULLOUT_CHECKLIST_OPTIONS,
  loadPulloutChecklistOptions,
  type PulloutChecklistOptions,
} from "@/features/logistics/services/pullout-checklist-options";
import { pulloutPostingService } from "@/features/logistics/services/pullout-posting.service";
import {
  checkInTransitPulloutsInSap,
  checkPulloutInSap,
} from "@/features/logistics/services/pullout-sap-check.service";
import { transferPostingService } from "@/features/logistics/services/transfer-posting.service";
import {
  resolveCreateBranchScope,
  type PostingActor,
} from "@/features/logistics/services/posting-support";
import type {
  DeliveryListSort,
  LogisticsListSortDir,
  PulloutListSort,
  TransferListSort,
} from "@/features/logistics/repositories/logistics.repository";
import {
  DELIVERY_WORKFLOW_CODE,
  TRANSFER_LEGACY_RELEASE_CODES,
} from "@/features/logistics/constants/workflow-codes";
import {
  resolveLogisticsBranchScope,
  transferListWhere,
} from "@/features/logistics/lib/transfer-visibility";
import {
  deliveryListWhere,
  pulloutListWhere,
  resolveDeliveryListScope,
} from "@/features/logistics/lib/logistics-list-scope";
import {
  parsePulloutDeliveryForm,
  PULLOUT_CREATE_INPUT_ERROR,
  PULLOUT_DELIVERY_DATE_ERROR,
  pulloutDeliverySchema,
  pulloutListSchema,
  pulloutSchema,
} from "@/features/logistics/schemas/pullout.schema";
import { transferLineRemarksSchema } from "@/features/logistics/lib/transfer-line-remarks";
import {
  DELIVERY_REMARKS_AUDIT_ACTION,
  deliveryRemarksSchema,
} from "@/features/logistics/lib/delivery-remarks";
import { reasonStatusService } from "@/features/reason-status/services/reason-status.service";
import { parseKpiStatusParam } from "@/lib/kpi-cards/status-filter";
import { parseTablePageSize } from "@/components/data-table/table-page-size";
import { parseDateRangeFilter } from "@/utils/date-range-filter";
import { requireAnyPermission, requirePermission } from "@/lib/auth/permissions";
import { prisma } from "@/lib/database/client";
import { parseListSearch } from "@/lib/shared/pagination";

/** Closing a SAP-closed order sits with Check SAP on Deliveries: Dispatch or Manage. */
const DISPATCH_PERMISSIONS = [LOGISTICS_DELIVERY_DISPATCH, LOGISTICS_MANAGE] as const;

const PULLOUT_CREATE_GATES = PULLOUT_CREATE_PERMISSIONS;
/** List edit, Send, and Check SAP. */
const PULLOUT_MANAGE_GATES = PULLOUT_MANAGE_PERMISSIONS;
/** Reads the create and edit forms both need (serials, branches). */
const PULLOUT_FORM_GATES = [...PULLOUT_CREATE_GATES, ...PULLOUT_MANAGE_GATES] as const;

const DELIVERY_SORT_FIELDS = new Set<DeliveryListSort>([
  "deliveryNo",
  "orderNumber",
  "spApprovedAt",
  "branch",
  "status",
]);
const TRANSFER_SORT_FIELDS = new Set<TransferListSort>([
  "transferNo",
  "fromBranch",
  "toBranch",
  "status",
]);
const PULLOUT_SORT_FIELDS = new Set<PulloutListSort>([
  "pulloutNo",
  "branch",
  "reason",
  "status",
]);

function parseSortDir(value?: string): LogisticsListSortDir | undefined {
  return value === "asc" || value === "desc" ? value : undefined;
}

function parseDeliverySort(value?: string): DeliveryListSort | undefined {
  return value && DELIVERY_SORT_FIELDS.has(value as DeliveryListSort)
    ? (value as DeliveryListSort)
    : undefined;
}

function parseTransferSort(value?: string): TransferListSort | undefined {
  return value && TRANSFER_SORT_FIELDS.has(value as TransferListSort)
    ? (value as TransferListSort)
    : undefined;
}

function parsePulloutSort(value?: string): PulloutListSort | undefined {
  return value && PULLOUT_SORT_FIELDS.has(value as PulloutListSort)
    ? (value as PulloutListSort)
    : undefined;
}

const deliverySchema = z.object({ branchId: z.string().min(1) });
const transferSchema = z.object({
  fromBranchId: z.string().min(1),
  toBranchId: z.string().min(1),
  quantity: z.number().int().positive(),
  serialNumberIds: z.array(z.string().min(1)).min(1),
  lineRemarks: transferLineRemarksSchema,
  transferNo: z
    .string()
    .trim()
    .max(64)
    .optional()
    .transform((value) => value || undefined),
});
const serialIdsSchema = z.object({
  serialNumberIds: z.array(z.string().min(1)).min(1),
});

const placeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("BRANCH"), id: z.string().min(1) }),
  z.object({ kind: z.literal("WAREHOUSE"), id: z.string().min(1), locationId: z.string().min(1).nullish() }),
]);
const deliveryTransferSchema = z.object({
  deliveryId: z.string().min(1),
  release: placeSchema,
  receive: placeSchema,
  lines: z
    .array(z.object({ serialNumberId: z.string().min(1), remarks: z.string().max(500).nullish() }))
    .min(1),
});

function nextNo(prefix: string) {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}`;
}

function revalidateLogisticsPaths() {
  revalidatePath("/logistics");
  revalidatePath("/logistics/deliveries");
  revalidatePath("/logistics/delivery-transfers");
  revalidatePath("/logistics/transfers");
  revalidatePath("/logistics/pickups");
}

function revalidateDelivery(id: string) {
  revalidateLogisticsPaths();
  revalidatePath(`/logistics/deliveries/${id}`);
  revalidatePath("/operations");
  revalidatePath("/inventory");
}

function postingActor(session: {
  user: { tenantId: string; id: string; permissions?: string[] };
}): PostingActor {
  return {
    tenantId: session.user.tenantId,
    userId: session.user.id,
    permissions: session.user.permissions,
  };
}

function actionError(error: unknown, fallback: string) {
  return { error: error instanceof Error ? error.message : fallback };
}

export interface LogisticsKpis {
  total: number;
  statuses: {
    code: string;
    name: string;
    count: number;
    color: string | null;
    sortOrder: number;
  }[];
}

async function buildLogisticsKpis(
  tenantId: string,
  category: "delivery_workflow" | "transfer_workflow" | "pullout_workflow",
  countByStatus: () => Promise<{ statusCodeId: string; _count: { id: number } }[]>,
  countAll: () => Promise<number>,
): Promise<LogisticsKpis> {
  const codes = await reasonStatusService.listActiveCodes(tenantId, category);
  const [statusGroups, total] = await Promise.all([countByStatus(), countAll()]);
  const countByCodeId = new Map(statusGroups.map((g) => [g.statusCodeId, g._count.id]));
  return {
    total,
    statuses: codes.map((c) => ({
      code: c.code,
      name: c.name,
      color: c.color,
      sortOrder: c.sortOrder,
      count: countByCodeId.get(c.id) ?? 0,
    })),
  };
}

type ListSession = { user: { tenantId: string; id: string; permissions?: string[] } };

/** AOR filter for the Deliveries list and its counts. */
async function sessionDeliveryScope(session: ListSession) {
  return deliveryListWhere(
    await resolveDeliveryListScope({
      tenantId: session.user.tenantId,
      userId: session.user.id,
      permissions: session.user.permissions,
    }),
  );
}

/** AOR filter for the Pull-outs list and its counts. */
async function sessionPulloutScope(session: ListSession) {
  return pulloutListWhere(
    await resolveLogisticsBranchScope({
      tenantId: session.user.tenantId,
      userId: session.user.id,
      permissions: session.user.permissions,
    }),
  );
}

/** Status card counts; an SP approval date range (`?from=&to=`) narrows them like the list. */
export async function getDeliveryKpisAction(input?: {
  from?: string;
  to?: string;
}): Promise<LogisticsKpis> {
  const session = await requireAnyPermission([...LOGISTICS_PAGE_PERMISSIONS]);
  const tid = session.user.tenantId;
  const spApproved = parseDateRangeFilter({ from: input?.from, to: input?.to });
  const scope = await sessionDeliveryScope(session);
  return buildLogisticsKpis(
    tid,
    "delivery_workflow",
    () => logisticsRepository.countDeliveriesByStatus(tid, spApproved, scope),
    () => logisticsRepository.countAllDeliveries(tid, spApproved, scope),
  );
}

export async function getTransferKpisAction(): Promise<LogisticsKpis> {
  const session = await requireAnyPermission([...TRANSFERS_PAGE_PERMISSIONS]);
  const tid = session.user.tenantId;
  const where = transferListWhere(
    await resolveLogisticsBranchScope({
      tenantId: tid,
      userId: session.user.id,
      permissions: session.user.permissions,
    }),
  );
  const kpis = await buildLogisticsKpis(
    tid,
    "transfer_workflow",
    () => logisticsRepository.countTransfersByStatus(tid, where),
    () => logisticsRepository.countAllTransfers(tid, where),
  );
  // Approval sends units in transit; the old release steps only count while a transfer waits there.
  return {
    ...kpis,
    statuses: kpis.statuses.filter(
      (status) => status.count > 0 || !TRANSFER_LEGACY_RELEASE_CODES.includes(status.code),
    ),
  };
}

export async function getPulloutKpisAction(): Promise<LogisticsKpis> {
  const session = await requirePermission(PULLOUTS_VIEW);
  const tid = session.user.tenantId;
  const scope = await sessionPulloutScope(session);
  return buildLogisticsKpis(
    tid,
    "pullout_workflow",
    () => logisticsRepository.countPulloutsByStatus(tid, scope),
    () => logisticsRepository.countAllPullouts(tid, scope),
  );
}

export async function listDeliveriesAction(input?: {
  page?: number;
  limit?: number;
  sort?: string;
  sortDir?: string;
  /** Delivery no., SAP or DR no., branch, order, status, or a unit serial. */
  q?: string;
  status?: string;
  /** SP approval date range, YYYY-MM-DD inclusive (Manila). */
  from?: string;
  to?: string;
}) {
  const session = await requireAnyPermission([...LOGISTICS_PAGE_PERMISSIONS]);
  const scope = await sessionDeliveryScope(session);
  return logisticsRepository.listDeliveries(
    session.user.tenantId,
    {
      page: input?.page,
      limit: parseTablePageSize(input?.limit),
    },
    { field: parseDeliverySort(input?.sort), dir: parseSortDir(input?.sortDir) },
    parseKpiStatusParam(input?.status),
    parseDateRangeFilter({ from: input?.from, to: input?.to }),
    scope,
    parseListSearch(input?.q),
  );
}

export async function getDeliveryDetailAction(id: string) {
  const session = await requireAnyPermission([...LOGISTICS_PAGE_PERMISSIONS]);
  try {
    const detail = await deliveryPostingService.getDetail(postingActor(session), id);
    return { success: true as const, detail };
  } catch (error) {
    return actionError(error, "Delivery not found");
  }
}

/** Saves the delivery's remarks at any stage. Blank clears them. */
export async function updateDeliveryRemarksAction(deliveryId: string, remarks: unknown) {
  const session = await requirePermission(LOGISTICS_DELIVERY_REMARKS);
  const parsed = deliveryRemarksSchema.safeParse(remarks);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the remarks" };
  try {
    const { deliveryNo, previous } = await deliveryPostingService.updateRemarks(
      postingActor(session),
      deliveryId,
      parsed.data,
    );
    if (previous !== parsed.data) {
      await auditService.log({
        tenantId: session.user.tenantId,
        userId: session.user.id,
        action: DELIVERY_REMARKS_AUDIT_ACTION,
        entityType: "BranchDelivery",
        entityId: deliveryId,
        metadata: { deliveryNo, previous, remarks: parsed.data },
      });
    }
    // Only the detail page shows remarks.
    revalidatePath(`/logistics/deliveries/${deliveryId}`);
    return { success: true as const, remarks: parsed.data };
  } catch (error) {
    return actionError(error, "Failed to save the remarks");
  }
}

export async function createDeliveryAction(input: unknown) {
  const session = await requirePermission(LOGISTICS_CREATE);
  const parsed = deliverySchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid input" };

  const statusCodeId = await reasonStatusService.requireCodeId(
    session.user.tenantId,
    "delivery_workflow",
    DELIVERY_WORKFLOW_CODE.approved,
  );

  const row = await prisma.branchDelivery.create({
    data: {
      tenantId: session.user.tenantId,
      branchId: parsed.data.branchId,
      deliveryNo: nextNo("DLV"),
      statusCodeId,
    },
    include: { branch: { select: { name: true } } },
  });

  await auditService.log({
    tenantId: session.user.tenantId,
    userId: session.user.id,
    action: "delivery.created",
    entityType: "BranchDelivery",
    entityId: row.id,
    metadata: {
      deliveryNo: row.deliveryNo,
      branchName: row.branch.name,
    },
  });

  revalidateLogisticsPaths();
  revalidatePath("/operations");
  return { success: true as const };
}

/**
 * Run the SAP Copy To follow-up now instead of waiting for the next cron tick (about every
 * 10 minutes). A run already in progress is joined, not repeated.
 */
export async function checkSapCopyToNowAction() {
  const session = await requireAnyPermission(SAP_CHECK_PERMISSIONS);
  try {
    const result = await runSapCopyToFollow(session.user.tenantId, { budgetMs: 45_000 });
    revalidateLogisticsPaths();
    if (result.importedOrders > 0) revalidatePath("/orders", "layout");
    return { success: true as const, ...result };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not check SAP" };
  }
}

/** Cancels an order whose SAP-made SO was closed in SAP without a DR, and closes its empty delivery. */
export async function closeOrderClosedInSapAction(deliveryId: string) {
  const session = await requireAnyPermission([...DISPATCH_PERMISSIONS]);
  try {
    const result = await closeOrderClosedInSap(postingActor(session), deliveryId);
    revalidateLogisticsPaths();
    revalidatePath("/orders", "layout");
    return { success: true as const, ...result };
  } catch (e) {
    return actionError(e, "Could not close the order");
  }
}

export async function listDeliveryReceiptLinesAction(id: string) {
  const session = await requireAnyPermission([...DELIVERY_RECEIVE_PERMISSIONS]);
  try {
    const result = await deliveryPostingService.listReceiptLines(
      {
        tenantId: session.user.tenantId,
        userId: session.user.id,
        permissions: session.user.permissions,
      },
      id,
    );
    return { success: true as const, ...result };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to load delivery serials" };
  }
}

/** Sync on the receive dialog: fills the delivery's DR number and date from its SAP document. */
export async function syncDeliveryDrDetailsAction(id: string) {
  const session = await requireAnyPermission([...DELIVERY_RECEIVE_PERMISSIONS]);
  try {
    const drDetails = await syncDeliveryDrDetails(
      {
        tenantId: session.user.tenantId,
        userId: session.user.id,
        permissions: session.user.permissions,
      },
      id,
    );
    revalidateDelivery(id);
    return { success: true as const, drDetails };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not sync the DR details" };
  }
}

export async function acceptDeliveryAction(id: string, input?: unknown) {
  const session = await requireAnyPermission([...DELIVERY_RECEIVE_PERMISSIONS]);
  const parsed = input
    ? z.object({ serialNumberIds: z.array(z.string().min(1)).optional() }).safeParse(input)
    : { success: true as const, data: {} };
  if (!parsed.success) return { error: "Invalid input" };

  try {
    const result = await deliveryPostingService.accept({
      tenantId: session.user.tenantId,
      userId: session.user.id,
      permissions: session.user.permissions,
      deliveryId: id,
      serialNumberIds: parsed.data.serialNumberIds,
    });
    revalidateDelivery(id);
    return {
      success: true as const,
      movedCount: result.movedCount,
      status: result.status,
      idempotent: result.idempotent,
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to accept delivery" };
  }
}

export async function listTransfersAction(input?: {
  page?: number;
  limit?: number;
  sort?: string;
  sortDir?: string;
  q?: string;
  status?: string;
}) {
  const session = await requireAnyPermission([...TRANSFERS_PAGE_PERMISSIONS]);
  const where = transferListWhere(
    await resolveLogisticsBranchScope({
      tenantId: session.user.tenantId,
      userId: session.user.id,
      permissions: session.user.permissions,
    }),
  );
  return logisticsRepository.listTransfers(
    session.user.tenantId,
    {
      page: input?.page,
      limit: parseTablePageSize(input?.limit),
    },
    { field: parseTransferSort(input?.sort), dir: parseSortDir(input?.sortDir) },
    where,
    parseListSearch(input?.q),
    parseKpiStatusParam(input?.status),
  );
}

const TRANSFER_RECEIVE_GATES = TRANSFER_PAGE_RECEIVE_PERMISSIONS;

function revalidateTransfer(id: string) {
  revalidateLogisticsPaths();
  revalidatePath(`/logistics/transfers/${id}`);
  revalidatePath("/operations");
  revalidatePath("/inventory");
}

function revalidatePullout(id?: string) {
  revalidateLogisticsPaths();
  if (id) revalidatePath(`/logistics/pickups/${id}`);
  revalidatePath("/operations");
  revalidatePath("/inventory");
}

export async function getTransferDetailAction(id: string) {
  const session = await requireAnyPermission([...TRANSFERS_PAGE_PERMISSIONS]);
  try {
    const detail = await transferPostingService.getDetail(postingActor(session), id);
    return { success: true as const, detail };
  } catch (error) {
    return actionError(error, "Transfer not found");
  }
}

export async function listTransferModelsAction(branchId: string) {
  const session = await requireAnyPermission([...TRANSFER_PAGE_CREATE_PERMISSIONS]);
  try {
    const models = await transferPostingService.listModels(postingActor(session), branchId);
    return { success: true as const, models };
  } catch (error) {
    return actionError(error, "Failed to load models");
  }
}

export async function listTransferSerialsAction(branchId: string, modelId: string) {
  const session = await requireAnyPermission([...TRANSFER_PAGE_CREATE_PERMISSIONS]);
  try {
    const serials = await transferPostingService.listSerials(postingActor(session), branchId, modelId);
    return { success: true as const, serials };
  } catch (error) {
    return actionError(error, "Failed to load serials");
  }
}

export async function createTransferAction(input: unknown) {
  const session = await requireAnyPermission([...TRANSFER_PAGE_CREATE_PERMISSIONS]);
  const parsed = transferSchema.safeParse(input);
  if (!parsed.success) return { error: "Choose branches and the serials to transfer" };
  try {
    const row = await transferPostingService.create(postingActor(session), parsed.data);
    revalidateTransfer(row.id);
    return { success: true as const, id: row.id, transferNo: row.transferNo };
  } catch (error) {
    return actionError(error, "Failed to create transfer");
  }
}

export async function uploadTransferAttachmentAction(formData: FormData) {
  const session = await requireAnyPermission([...TRANSFER_PAGE_CREATE_PERMISSIONS]);
  const transferId = formData.get("transferId");
  const file = formData.get("file");
  if (typeof transferId !== "string" || !transferId) return { error: "Missing transfer reference" };
  if (!(file instanceof File)) return { error: "No file selected" };
  try {
    await transferPostingService.addAttachment(postingActor(session), transferId, file);
    revalidateTransfer(transferId);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to attach the file");
  }
}

export async function approveTransferAction(id: string) {
  const session = await requireAnyPermission([...TRANSFER_PAGE_APPROVE_PERMISSIONS]);
  try {
    const result = await transferPostingService.approve(postingActor(session), id);
    revalidateTransfer(id);
    return {
      success: true as const,
      transferNo: result.transferNo,
      rsNo: result.rsNo,
      drNo: result.drNo,
    };
  } catch (error) {
    return actionError(error, "Failed to approve transfer");
  }
}

export async function rejectTransferAction(id: string) {
  const session = await requireAnyPermission([...TRANSFER_PAGE_APPROVE_PERMISSIONS]);
  try {
    await transferPostingService.reject(postingActor(session), id);
    revalidateTransfer(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to reject transfer");
  }
}

export async function executeTransferAction(id: string) {
  const session = await requirePermission(LOGISTICS_MANAGE);
  try {
    const result = await transferPostingService.release(postingActor(session), id);
    revalidateTransfer(id);
    return { success: true as const, movedCount: result.movedCount, idempotent: result.idempotent };
  } catch (error) {
    return actionError(error, "Failed to release transfer");
  }
}

export async function receiveTransferAction(id: string, input: unknown) {
  const session = await requireAnyPermission([...TRANSFER_RECEIVE_GATES]);
  const parsed = serialIdsSchema.safeParse(input);
  if (!parsed.success) return { error: "Select the serials that arrived" };
  try {
    const result = await transferPostingService.receive(
      postingActor(session),
      id,
      parsed.data.serialNumberIds,
    );
    revalidateTransfer(id);
    return { success: true as const, ...result };
  } catch (error) {
    return actionError(error, "Failed to receive transfer");
  }
}

const rejectSerialSchema = z.object({
  serialNumberId: z.string().min(1),
  remarks: z.string().trim().min(1).max(500),
});

export async function rejectTransferSerialAction(id: string, input: unknown) {
  const session = await requireAnyPermission([...TRANSFER_RECEIVE_GATES]);
  const parsed = rejectSerialSchema.safeParse(input);
  if (!parsed.success) return { error: "Say why this serial was rejected" };
  try {
    const result = await transferPostingService.rejectSerial(
      postingActor(session),
      id,
      parsed.data.serialNumberId,
      parsed.data.remarks,
    );
    revalidateTransfer(id);
    return { success: true as const, ...result };
  } catch (error) {
    return actionError(error, "Failed to reject serial");
  }
}

export async function listPulloutsAction(input?: {
  page?: number;
  limit?: number;
  sort?: string;
  sortDir?: string;
  q?: string;
  status?: string;
  from?: string;
  to?: string;
}) {
  const session = await requirePermission(PULLOUTS_VIEW);
  const scope = await sessionPulloutScope(session);
  return logisticsRepository.listPullouts(
    session.user.tenantId,
    {
      page: input?.page,
      limit: parseTablePageSize(input?.limit),
    },
    { field: parsePulloutSort(input?.sort), dir: parseSortDir(input?.sortDir) },
    parseListSearch(input?.q),
    parseKpiStatusParam(input?.status),
    parseDateRangeFilter({ from: input?.from, to: input?.to }),
    scope,
  );
}

export async function getPulloutDetailAction(id: string) {
  const session = await requirePermission(PULLOUTS_VIEW);
  try {
    const detail = await pulloutPostingService.getDetail(postingActor(session), id);
    return { success: true as const, detail };
  } catch (error) {
    return actionError(error, "Pull-out not found");
  }
}

export async function listPulloutSerialsAction(branchId: string) {
  const session = await requireAnyPermission([...PULLOUT_FORM_GATES]);
  try {
    const serials = await pulloutPostingService.listSerials(postingActor(session), branchId);
    return { success: true as const, serials };
  } catch (error) {
    return actionError(error, "Failed to load serials");
  }
}

export type { PulloutChecklistOptions };

/** Active pull-out checklist names for people who can create a pull-out. */
export async function listPulloutChecklistOptionsAction(): Promise<
  PulloutChecklistOptions & { error?: string }
> {
  const session = await requireAnyPermission([...PULLOUT_CREATE_GATES]);
  try {
    return await loadPulloutChecklistOptions(session.user.tenantId);
  } catch (error) {
    return {
      ...EMPTY_PULLOUT_CHECKLIST_OPTIONS,
      ...actionError(error, "Failed to load pull-out checklist options"),
    };
  }
}

export async function createPulloutAction(input: unknown) {
  const session = await requireAnyPermission([...PULLOUT_CREATE_GATES]);
  const parsed = pulloutSchema.safeParse(input);
  if (!parsed.success) return { error: PULLOUT_CREATE_INPUT_ERROR };
  try {
    const row = await pulloutPostingService.create(postingActor(session), parsed.data);
    revalidatePullout(row.id);
    return { success: true as const, id: row.id, pulloutNo: row.pulloutNo };
  } catch (error) {
    return actionError(error, "Failed to create pull-out");
  }
}

export async function uploadPulloutAttachmentAction(formData: FormData) {
  const session = await requireAnyPermission([...PULLOUT_CREATE_GATES]);
  const pulloutId = formData.get("pulloutId");
  const file = formData.get("file");
  if (typeof pulloutId !== "string" || !pulloutId) return { error: "Missing pull-out reference" };
  if (!(file instanceof File)) return { error: "No file selected" };
  try {
    await pulloutPostingService.addAttachment(postingActor(session), pulloutId, file);
    revalidatePullout(pulloutId);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to attach the file");
  }
}

export async function approvePulloutLineAction(id: string, serialNumberId: string) {
  const session = await requireAnyPermission([...PULLOUT_APPROVE_PERMISSIONS]);
  try {
    await pulloutPostingService.approveLine(postingActor(session), id, serialNumberId);
    revalidatePullout(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to approve this unit");
  }
}

export async function deletePulloutLineAction(id: string, serialNumberId: string, remarks: string) {
  const session = await requireAnyPermission([...PULLOUT_APPROVE_PERMISSIONS]);
  try {
    await pulloutPostingService.deleteLine(postingActor(session), id, serialNumberId, remarks);
    revalidatePullout(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to delete this unit");
  }
}

export async function approvePulloutTlAction(id: string) {
  const session = await requireAnyPermission([...PULLOUT_APPROVE_PERMISSIONS]);
  try {
    await pulloutPostingService.approve(postingActor(session), id);
    revalidatePullout(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to approve pull-out");
  }
}

export async function rejectPulloutAction(id: string) {
  const session = await requireAnyPermission([...PULLOUT_APPROVE_PERMISSIONS]);
  try {
    await pulloutPostingService.reject(postingActor(session), id);
    revalidatePullout(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to reject pull-out");
  }
}

export async function schedulePulloutAction(id: string) {
  const session = await requireAnyPermission([...PULLOUT_MANAGE_GATES]);
  try {
    await pulloutPostingService.updateList(postingActor(session), { pulloutId: id });
    revalidatePullout(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to save the pull-out list");
  }
}

export async function updatePulloutListAction(id: string, input: unknown) {
  const session = await requireAnyPermission([...PULLOUT_MANAGE_GATES]);
  const parsed = pulloutListSchema.safeParse(input);
  if (!parsed.success) return { error: "Choose the serials on this list" };
  const delivery = parsePulloutDeliveryForm(parsed.data);
  if (!delivery) return { error: PULLOUT_DELIVERY_DATE_ERROR };
  try {
    await pulloutPostingService.updateList(postingActor(session), {
      pulloutId: id,
      ...delivery,
      notes: parsed.data.notes,
      serialNumberIds: parsed.data.serialNumberIds,
      addedLines: parsed.data.addedLines,
    });
    revalidatePullout(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to save the pull-out list");
  }
}

/** In-transit pull-outs: saves only the waybill, courier, schedule and actual date. */
export async function updatePulloutDeliveryAction(id: string, input: unknown) {
  const session = await requireAnyPermission([...PULLOUT_MANAGE_GATES]);
  const parsed = pulloutDeliverySchema.safeParse(input);
  if (!parsed.success) return { error: "Check the delivery details" };
  const delivery = parsePulloutDeliveryForm(parsed.data);
  if (!delivery) return { error: PULLOUT_DELIVERY_DATE_ERROR };
  try {
    await pulloutPostingService.updateDelivery(postingActor(session), { pulloutId: id, ...delivery });
    revalidatePullout(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to save the delivery details");
  }
}

export async function releasePulloutAction(id: string) {
  const session = await requireAnyPermission([...PULLOUT_MANAGE_GATES]);
  try {
    await pulloutPostingService.finalize(postingActor(session), id);
    revalidatePullout(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to send the pull-out");
  }
}

/**
 * Looks up the IT/Return SAP users made for a sent pull-out (row UDF `ISMS_Pullout_Number`),
 * links the units and marks them Pulled out, then follows any DR that redelivered them.
 */
export async function checkPulloutSapAction(id: string) {
  const session = await requireAnyPermission([...PULLOUT_MANAGE_GATES]);
  if (!id) return { error: "Choose a pull-out" };
  try {
    const result = await checkPulloutInSap(postingActor(session), id);
    revalidatePullout(id);
    if (result.redeliveries.length > 0) revalidatePath("/logistics/deliveries");
    return { success: true as const, result };
  } catch (error) {
    return actionError(error, "Failed to check SAP");
  }
}

/** List-level Check SAP: follows every In transit pull-out in the person's scope. */
export async function checkInTransitPulloutsSapAction() {
  const session = await requireAnyPermission([...PULLOUT_MANAGE_GATES]);
  try {
    const result = await checkInTransitPulloutsInSap(postingActor(session));
    revalidatePullout();
    return { success: true as const, result };
  } catch (error) {
    return actionError(error, "Failed to check SAP");
  }
}

/**
 * Cancels a pull-out after Team Lead approval. When sent, its linked Returns are closed and
 * ITs cancelled in SAP first; units go back to STK/DEF except those on a Return.
 */
export async function cancelPulloutAction(id: string) {
  const session = await requireAnyPermission([...PULLOUT_MANAGE_GATES]);
  if (!id) return { error: "Choose a pull-out" };
  try {
    const result = await pulloutPostingService.cancel(postingActor(session), id);
    revalidatePullout(id);
    return { success: true as const, sapDone: result.sapDone };
  } catch (error) {
    return actionError(error, "Failed to cancel the pull-out");
  }
}

/** Branches for the create forms: only the person's area-of-responsibility branches, all when they have none. */
export async function listBranchesForLogisticsAction() {
  const session = await requireAnyPermission([
    ...TRANSFER_PAGE_CREATE_PERMISSIONS,
    ...PULLOUT_FORM_GATES,
  ]);
  const scope = await resolveCreateBranchScope(session.user.tenantId, session.user.id);
  return prisma.branch.findMany({
    where: {
      tenantId: session.user.tenantId,
      deletedAt: null,
      ...(scope === null ? {} : { id: { in: scope } }),
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, dealerId: true },
  });
}

/**
 * Branches for the transfer create form: every branch, flagged `releasable` when it is in the
 * person's area of responsibility. Releasing stays AOR-scoped; any branch may receive (client, 2026-12-02).
 */
export async function listTransferBranchesAction() {
  const session = await requireAnyPermission([...TRANSFER_PAGE_CREATE_PERMISSIONS]);
  const [scope, branches] = await Promise.all([
    resolveCreateBranchScope(session.user.tenantId, session.user.id),
    prisma.branch.findMany({
      where: { tenantId: session.user.tenantId, deletedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true, dealerId: true },
    }),
  ]);
  return branches.map((branch) => ({
    ...branch,
    releasable: scope === null || scope.includes(branch.id),
  }));
}

export async function listWarehousesForLogisticsAction() {
  const session = await requireAnyPermission([
    ...TRANSFER_PAGE_CREATE_PERMISSIONS,
    ...PULLOUT_FORM_GATES,
  ]);
  return prisma.warehouse.findMany({
    where: { tenantId: session.user.tenantId, deletedAt: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
  });
}

export async function listPulloutReasonCodesAction() {
  const session = await requireAnyPermission([...PULLOUT_FORM_GATES]);
  return reasonStatusService.listActiveCodes(session.user.tenantId, "pullout_reason");
}


const DELIVERY_TRANSFER_PERMISSIONS = [
  LOGISTICS_DELIVERY_TRANSFER_CREATE,
  LOGISTICS_DELIVERY_TRANSFER_APPROVE,
  LOGISTICS_DELIVERY_TRANSFER_RECEIVE,
] as const;
const DELIVERY_TRANSFER_VIEW_PERMISSIONS = [
  ...LOGISTICS_PAGE_PERMISSIONS,
  ...DELIVERY_TRANSFER_PERMISSIONS,
] as const;

function revalidateDeliveryTransfer(id: string) {
  revalidateLogisticsPaths();
  revalidatePath(`/logistics/delivery-transfers/${id}`);
  revalidatePath("/operations");
  revalidatePath("/inventory");
}

export async function listDeliveryTransfersAction(input?: { page?: number; limit?: number }) {
  const session = await requireAnyPermission([...DELIVERY_TRANSFER_VIEW_PERMISSIONS]);
  return deliveryTransferService.list(session.user.tenantId, {
    page: input?.page,
    limit: parseTablePageSize(input?.limit),
  });
}

export async function getDeliveryTransferDetailAction(id: string) {
  const session = await requireAnyPermission([...DELIVERY_TRANSFER_VIEW_PERMISSIONS]);
  try {
    const detail = await deliveryTransferService.getDetail(postingActor(session), id);
    return { success: true as const, detail };
  } catch (error) {
    return actionError(error, "Unit transfer not found");
  }
}

/** Places and defaults for the create dialog. */
export async function prepareDeliveryTransferAction(
  deliveryId: string,
  serialNumberIds: string[],
): Promise<
  { success: true; draft: DeliveryTransferDraft; createdByName: string } | { error: string }
> {
  const session = await requireAnyPermission([LOGISTICS_DELIVERY_TRANSFER_CREATE]);
  const parsed = z.array(z.string().min(1)).min(1).safeParse(serialNumberIds);
  if (!parsed.success) return { error: "Select the units to transfer" };
  try {
    const draft = await deliveryTransferService.prepare(postingActor(session), deliveryId, parsed.data);
    return { success: true as const, draft, createdByName: session.user.name || session.user.email || "You" };
  } catch (error) {
    return actionError(error, "Failed to load branches and warehouses");
  }
}

export async function createDeliveryTransferAction(input: unknown) {
  const session = await requireAnyPermission([LOGISTICS_DELIVERY_TRANSFER_CREATE]);
  const parsed = deliveryTransferSchema.safeParse(input);
  if (!parsed.success) return { error: "Choose branch release, branch receive, and the units to transfer" };
  try {
    const row = await deliveryTransferService.create(postingActor(session), parsed.data);
    revalidateDeliveryTransfer(row.id);
    return { success: true as const, id: row.id, transferNo: row.transferNo };
  } catch (error) {
    return actionError(error, "Failed to create the unit transfer");
  }
}

export async function updateDeliveryTransferLineRemarksAction(lineId: string, remarks: string) {
  const session = await requireAnyPermission([
    LOGISTICS_DELIVERY_TRANSFER_CREATE,
    LOGISTICS_DELIVERY_TRANSFER_APPROVE,
  ]);
  const parsed = z.string().max(500).safeParse(remarks);
  if (!parsed.success) return { error: "Remarks can be up to 500 characters" };
  try {
    const result = await deliveryTransferService.updateLineRemarks(postingActor(session), lineId, parsed.data);
    revalidatePath(`/logistics/delivery-transfers/${result.transferId}`);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to save remarks");
  }
}

export async function decideDeliveryTransferLineAction(lineId: string, action: unknown) {
  const session = await requireAnyPermission([LOGISTICS_DELIVERY_TRANSFER_APPROVE]);
  const parsed = z.enum(["APPROVE", "REMOVE"]).safeParse(action);
  if (!parsed.success) return { error: "Invalid action" };
  try {
    const result = await deliveryTransferService.decideLine(postingActor(session), lineId, parsed.data);
    revalidateDeliveryTransfer(result.transferId);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to update the transfer line");
  }
}

export async function releaseDeliveryTransferAction(id: string) {
  const session = await requireAnyPermission([LOGISTICS_DELIVERY_TRANSFER_APPROVE]);
  try {
    const result = await deliveryTransferService.release(postingActor(session), id);
    revalidateDeliveryTransfer(id);
    return { success: true as const, ...result };
  } catch (error) {
    return actionError(error, "Failed to release the transfer");
  }
}

export async function retryDeliveryTransferSapAction(id: string) {
  const session = await requireAnyPermission([LOGISTICS_DELIVERY_TRANSFER_APPROVE]);
  try {
    const result = await deliveryTransferService.retrySap(postingActor(session), id);
    revalidateDeliveryTransfer(id);
    return { success: true as const, ...result };
  } catch (error) {
    return actionError(error, "Failed to retry the SAP posting");
  }
}

export async function cancelDeliveryTransferAction(id: string) {
  const session = await requireAnyPermission([LOGISTICS_DELIVERY_TRANSFER_APPROVE]);
  try {
    await deliveryTransferService.cancelInTransit(postingActor(session), id);
    revalidateDeliveryTransfer(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to cancel the transfer");
  }
}

export async function receiveDeliveryTransferLineAction(lineId: string) {
  const session = await requireAnyPermission([LOGISTICS_DELIVERY_TRANSFER_RECEIVE]);
  try {
    const result = await deliveryTransferService.receiveLine(postingActor(session), lineId);
    revalidateDeliveryTransfer(result.transferId);
    return { success: true as const, status: result.status };
  } catch (error) {
    return actionError(error, "Failed to receive the unit");
  }
}

const DELIVERY_RETURN_PERMISSIONS = [
  LOGISTICS_DELIVERY_RETURN_REQUEST,
  LOGISTICS_DELIVERY_RETURN_APPROVE,
] as const;

function revalidateDeliveryReturn() {
  revalidateLogisticsPaths();
  revalidatePath("/operations");
  revalidatePath("/inventory");
}

export async function requestDeliveryReturnAction(deliveryId: string, remarks: unknown, units?: unknown) {
  const session = await requireAnyPermission([LOGISTICS_DELIVERY_RETURN_REQUEST]);
  const parsed = deliveryReturnReasonSchema.safeParse(remarks);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the remarks" };
  const parsedUnits = deliveryReturnUnitsSchema.safeParse(units);
  if (!parsedUnits.success) return { error: parsedUnits.error.issues[0]?.message ?? "Tick the units to reject" };
  try {
    const row = await deliveryReturnService.request(postingActor(session), { deliveryId, reason: parsed.data, units: parsedUnits.data });
    revalidateDelivery(deliveryId);
    return {
      success: true as const,
      id: row.id,
      requestNo: row.requestNo,
      status: row.status,
      sapDocNo: row.sapDocNo,
      sapError: row.sapError,
    };
  } catch (error) {
    return actionError(error, "Failed to request the return");
  }
}

export async function getDeliveryReturnAction(
  returnId: string,
): Promise<{ success: true; detail: DeliveryReturnDetail } | { error: string }> {
  const session = await requireAnyPermission([...LOGISTICS_PAGE_PERMISSIONS, ...DELIVERY_RETURN_PERMISSIONS]);
  try {
    const detail = await deliveryReturnService.get(postingActor(session), returnId);
    return { success: true as const, detail };
  } catch (error) {
    return actionError(error, "Failed to load the return request");
  }
}

export async function decideDeliveryReturnAction(returnId: string, input: unknown) {
  const session = await requireAnyPermission([LOGISTICS_DELIVERY_RETURN_APPROVE]);
  const parsed = deliveryReturnDecisionSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const outcome = await deliveryReturnService.decide(
      postingActor(session),
      returnId,
      parsed.data.action,
      parsed.data.note,
    );
    revalidateDeliveryReturn();
    return { success: true as const, ...outcome };
  } catch (error) {
    return actionError(error, "Failed to decide the return request");
  }
}

export async function cancelDeliveryReturnAction(returnId: string, note: unknown) {
  const session = await requireAnyPermission([LOGISTICS_DELIVERY_RETURN_APPROVE, LOGISTICS_DELIVERY_RETURN_REQUEST]);
  const parsed = deliveryReturnCancelNoteSchema.safeParse(note);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Enter the reason for cancelling the return" };
  try {
    const outcome = await deliveryReturnService.cancelApproved(postingActor(session), returnId, parsed.data);
    revalidateDeliveryReturn();
    return { success: true as const, ...outcome };
  } catch (error) {
    return actionError(error, "Failed to cancel the return");
  }
}

export async function retryDeliveryReturnSapAction(returnId: string) {
  const session = await requireAnyPermission([...DELIVERY_RETURN_PERMISSIONS]);
  try {
    const outcome = await deliveryReturnService.retrySap(postingActor(session), returnId);
    revalidateDeliveryReturn();
    return { success: true as const, ...outcome };
  } catch (error) {
    return actionError(error, "Failed to retry the SAP posting");
  }
}
