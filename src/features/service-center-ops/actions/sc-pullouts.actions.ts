"use server";

import { parseKpiStatusParam } from "@/lib/kpi-cards/status-filter";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { LogisticsKpis } from "@/features/logistics/actions/logistics.actions";
import {
  parsePulloutDeliveryForm,
  PULLOUT_DELIVERY_DATE_ERROR,
  pulloutDeliverySchema,
  pulloutLineSchema,
  pulloutListSchema,
} from "@/features/logistics/schemas/pullout.schema";
import type { PostingActor } from "@/features/logistics/services/posting-support";
import {
  EMPTY_PULLOUT_CHECKLIST_OPTIONS,
  loadPulloutChecklistOptions,
  type PulloutChecklistOptions,
} from "@/features/logistics/services/pullout-checklist-options";
import { reasonStatusService } from "@/features/reason-status/services/reason-status.service";
import {
  SC_LOGISTICS_ACCESS,
  SC_LOGISTICS_APPROVE,
  SC_LOGISTICS_CREATE,
  SC_LOGISTICS_MANAGE,
} from "@/features/service-center-ops/constants/sc-permissions";
import {
  scOpsRepository,
  type ScPulloutListSort,
} from "@/features/service-center-ops/repositories/sc-ops.repository";
import { scPulloutPostingService } from "@/features/service-center-ops/services/sc-pullout-posting.service";
import {
  checkInTransitScPulloutsInSap,
  checkScPulloutInSap,
} from "@/features/service-center-ops/services/sc-pullout-sap-check.service";
import { resolveScIdsForUser } from "@/features/service-center-ops/services/sc-scope";
import { parseTablePageSize } from "@/components/data-table/table-page-size";
import { requireAnyPermission, requirePermission } from "@/lib/auth/permissions";
import { prisma } from "@/lib/database/client";
import { parseListSearch } from "@/lib/shared/pagination";
import { parseDateRangeFilter } from "@/utils/date-range-filter";

/**
 * Service center pull-outs. Same actions as branch pull-outs (`logistics.actions`), gated by
 * SC logistics permissions and SC area of responsibility. The flow ends at Send; Check SAP
 * then follows the IT/Return and any redelivery DR, as on branch pull-outs.
 */

const CREATE_PERMISSIONS = [SC_LOGISTICS_CREATE] as const;
/** Reads the create and list-edit forms both need (centers, serials, checklist options). */
const FORM_PERMISSIONS = [SC_LOGISTICS_CREATE, SC_LOGISTICS_MANAGE] as const;
const TL_PERMISSIONS = [SC_LOGISTICS_APPROVE] as const;
const SORT_FIELDS = new Set<ScPulloutListSort>(["pulloutNo", "serviceCenter", "reason", "status"]);

const scPulloutSchema = z.object({
  serviceCenterId: z.string().min(1),
  lines: z.array(pulloutLineSchema).min(1),
  notes: z.string().optional(),
});

type ActionResult = { success: true } | { error: string };

function actor(session: {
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

function revalidateScPullout(id?: string) {
  revalidatePath("/service-centers/pullouts");
  if (id) revalidatePath(`/service-centers/pullouts/${id}`);
  revalidatePath("/service-centers/inventory");
}

function parseSort(value?: string): ScPulloutListSort | undefined {
  return value && SORT_FIELDS.has(value as ScPulloutListSort) ? (value as ScPulloutListSort) : undefined;
}

async function scopeOf(session: Awaited<ReturnType<typeof requireAnyPermission>>) {
  return resolveScIdsForUser(session.user.tenantId, session.user.id, session.user.permissions);
}

export async function listScPulloutsAction(input?: {
  page?: number;
  limit?: number;
  sort?: string;
  sortDir?: string;
  q?: string;
  status?: string;
  from?: string;
  to?: string;
}) {
  const session = await requireAnyPermission([...SC_LOGISTICS_ACCESS]);
  return scOpsRepository.listPullouts(
    session.user.tenantId,
    await scopeOf(session),
    { page: input?.page, limit: parseTablePageSize(input?.limit) },
    {
      field: parseSort(input?.sort),
      dir: input?.sortDir === "asc" || input?.sortDir === "desc" ? input.sortDir : undefined,
    },
    parseListSearch(input?.q),
    parseKpiStatusParam(input?.status),
    parseDateRangeFilter({ from: input?.from, to: input?.to }),
  );
}

export async function getScPulloutKpisAction(): Promise<LogisticsKpis> {
  const session = await requireAnyPermission([...SC_LOGISTICS_ACCESS]);
  const tenantId = session.user.tenantId;
  const scope = await scopeOf(session);
  const [codes, groups, total] = await Promise.all([
    reasonStatusService.listActiveCodes(tenantId, "pullout_workflow"),
    scOpsRepository.countPulloutsByStatus(tenantId, scope),
    scOpsRepository.countAllPullouts(tenantId, scope),
  ]);
  const countByCodeId = new Map(groups.map((group) => [group.statusCodeId, group._count.id]));
  return {
    total,
    statuses: codes.map((code) => ({
      code: code.code,
      name: code.name,
      color: code.color,
      sortOrder: code.sortOrder,
      count: countByCodeId.get(code.id) ?? 0,
    })),
  };
}

export async function getScPulloutDetailAction(id: string) {
  const session = await requireAnyPermission([...SC_LOGISTICS_ACCESS]);
  try {
    const detail = await scPulloutPostingService.getDetail(actor(session), id);
    return { success: true as const, detail };
  } catch (error) {
    return actionError(error, "Pull-out not found");
  }
}

/** Service centers for the create form: the person's area of responsibility. */
export async function listScCentersForPulloutsAction() {
  const session = await requireAnyPermission([...FORM_PERMISSIONS]);
  const scope = await scopeOf(session);
  return prisma.serviceCenter.findMany({
    where: {
      tenantId: session.user.tenantId,
      deletedAt: null,
      status: "active",
      ...(scope ? { id: { in: scope } } : {}),
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

export async function listScPulloutSerialsAction(serviceCenterId: string) {
  const session = await requireAnyPermission([...FORM_PERMISSIONS]);
  try {
    const serials = await scPulloutPostingService.listSerials(actor(session), serviceCenterId);
    return { success: true as const, serials };
  } catch (error) {
    return actionError(error, "Failed to load serials");
  }
}

export async function listScPulloutChecklistOptionsAction(): Promise<
  PulloutChecklistOptions & { error?: string }
> {
  const session = await requireAnyPermission([...FORM_PERMISSIONS]);
  try {
    return await loadPulloutChecklistOptions(session.user.tenantId);
  } catch (error) {
    return {
      ...EMPTY_PULLOUT_CHECKLIST_OPTIONS,
      ...actionError(error, "Failed to load pull-out checklist options"),
    };
  }
}

export async function createScPulloutAction(input: unknown) {
  const session = await requireAnyPermission([...CREATE_PERMISSIONS]);
  const parsed = scPulloutSchema.safeParse(input);
  if (!parsed.success) return { error: "Choose a service center and the details for each serial" };
  try {
    const row = await scPulloutPostingService.create(actor(session), parsed.data);
    revalidateScPullout(row.id);
    return { success: true as const, id: row.id, pulloutNo: row.pulloutNo };
  } catch (error) {
    return actionError(error, "Failed to create pull-out");
  }
}

export async function uploadScPulloutAttachmentAction(formData: FormData): Promise<ActionResult> {
  const session = await requireAnyPermission([...CREATE_PERMISSIONS]);
  const pulloutId = formData.get("pulloutId");
  const file = formData.get("file");
  if (typeof pulloutId !== "string" || !pulloutId) return { error: "Missing pull-out reference" };
  if (!(file instanceof File)) return { error: "No file selected" };
  try {
    await scPulloutPostingService.addAttachment(actor(session), pulloutId, file);
    revalidateScPullout(pulloutId);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to attach the file");
  }
}

export async function approveScPulloutLineAction(id: string, serialNumberId: string): Promise<ActionResult> {
  const session = await requireAnyPermission([...TL_PERMISSIONS]);
  try {
    await scPulloutPostingService.approveLine(actor(session), id, serialNumberId);
    revalidateScPullout(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to approve this unit");
  }
}

export async function deleteScPulloutLineAction(
  id: string,
  serialNumberId: string,
  remarks: string,
): Promise<ActionResult> {
  const session = await requireAnyPermission([...TL_PERMISSIONS]);
  try {
    await scPulloutPostingService.deleteLine(actor(session), id, serialNumberId, remarks);
    revalidateScPullout(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to delete this unit");
  }
}

export async function approveScPulloutAction(id: string): Promise<ActionResult> {
  const session = await requireAnyPermission([...TL_PERMISSIONS]);
  try {
    await scPulloutPostingService.approve(actor(session), id);
    revalidateScPullout(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to approve pull-out");
  }
}

export async function rejectScPulloutAction(id: string): Promise<ActionResult> {
  const session = await requireAnyPermission([...TL_PERMISSIONS]);
  try {
    await scPulloutPostingService.reject(actor(session), id);
    revalidateScPullout(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to reject pull-out");
  }
}

export async function updateScPulloutListAction(id: string, input: unknown): Promise<ActionResult> {
  const session = await requirePermission(SC_LOGISTICS_MANAGE);
  const parsed = pulloutListSchema.safeParse(input);
  if (!parsed.success) return { error: "Choose the serials on this list" };
  const delivery = parsePulloutDeliveryForm(parsed.data);
  if (!delivery) return { error: PULLOUT_DELIVERY_DATE_ERROR };
  try {
    await scPulloutPostingService.updateList(actor(session), {
      pulloutId: id,
      ...delivery,
      notes: parsed.data.notes,
      serialNumberIds: parsed.data.serialNumberIds,
      addedLines: parsed.data.addedLines,
    });
    revalidateScPullout(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to save the pull-out list");
  }
}

/** In-transit pull-outs: saves only the waybill, courier, schedule and actual date. */
export async function updateScPulloutDeliveryAction(id: string, input: unknown): Promise<ActionResult> {
  const session = await requirePermission(SC_LOGISTICS_MANAGE);
  const parsed = pulloutDeliverySchema.safeParse(input);
  if (!parsed.success) return { error: "Check the delivery details" };
  const delivery = parsePulloutDeliveryForm(parsed.data);
  if (!delivery) return { error: PULLOUT_DELIVERY_DATE_ERROR };
  try {
    await scPulloutPostingService.updateDelivery(actor(session), { pulloutId: id, ...delivery });
    revalidateScPullout(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to save the delivery details");
  }
}

export async function releaseScPulloutAction(id: string): Promise<ActionResult> {
  const session = await requirePermission(SC_LOGISTICS_MANAGE);
  try {
    await scPulloutPostingService.finalize(actor(session), id);
    revalidateScPullout(id);
    return { success: true as const };
  } catch (error) {
    return actionError(error, "Failed to send the pull-out");
  }
}

/**
 * Looks up the IT/Return SAP users made for a sent SC pull-out (row UDF `ISMS_Pullout_Number`),
 * links the units and marks them Pulled out, then follows any DR that redelivered them.
 */
export async function checkScPulloutSapAction(id: string) {
  const session = await requirePermission(SC_LOGISTICS_MANAGE);
  if (!id) return { error: "Choose a pull-out" };
  try {
    const result = await checkScPulloutInSap(actor(session), id);
    revalidateScPullout(id);
    if (result.redeliveries.length > 0) revalidatePath("/service-centers/deliveries");
    return { success: true as const, result };
  } catch (error) {
    return actionError(error, "Failed to check SAP");
  }
}

/** List-level Check SAP: follows every In transit SC pull-out in the person's scope. */
export async function checkInTransitScPulloutsSapAction() {
  const session = await requirePermission(SC_LOGISTICS_MANAGE);
  try {
    const result = await checkInTransitScPulloutsInSap(actor(session));
    revalidateScPullout();
    if (result.redeliveries > 0) revalidatePath("/service-centers/deliveries");
    return { success: true as const, result };
  } catch (error) {
    return actionError(error, "Failed to check SAP");
  }
}

/** Cancels an SC pull-out after Team Lead approval: SAP first (Returns closed, ITs cancelled). */
export async function cancelScPulloutAction(id: string) {
  const session = await requirePermission(SC_LOGISTICS_MANAGE);
  if (!id) return { error: "Choose a pull-out" };
  try {
    const result = await scPulloutPostingService.cancel(actor(session), id);
    revalidateScPullout(id);
    return { success: true as const, sapDone: result.sapDone };
  } catch (error) {
    return actionError(error, "Failed to cancel the pull-out");
  }
}
