"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { branchService } from "@/features/branches/services/branch.service";
import {
  PlanogramModelNotAllowedError,
  planogramService,
} from "@/features/planogram/services/planogram.service";
import { getUserBranchIds } from "@/lib/aor/scope";
import { hasPermission, requirePermission, requirePlanogramView } from "@/lib/auth/permissions";
import type { AppSession } from "@/lib/auth/session";

function revalidatePlanogram(branchId: string) {
  revalidatePath(`/settings/planogram/${branchId}`);
  revalidatePath(`/settings/branches/${branchId}/planogram`);
  revalidatePath("/settings/planogram");
  revalidatePath("/dashboard");
  revalidatePath("/orders");
}

async function requirePlanogramAccess() {
  const session = await requirePlanogramView();
  const canManage = hasPermission(session.user.permissions, "planogram.manage");
  return { session, canManage };
}

async function requirePlanogramManage() {
  return requirePermission("planogram.manage");
}

async function listScopedPlanogramBranches(session: AppSession) {
  const allBranches = await branchService.listBranches(session.user.tenantId);
  const all = allBranches.filter((b) => b.status === "active");

  const hasFullAccess =
    hasPermission(session.user.permissions, "planogram.manage") ||
    hasPermission(session.user.permissions, "branches.manage");

  if (hasFullAccess) {
    return all.map((b) => ({ id: b.id, name: b.name, sapCode: b.sapCode }));
  }

  const branchIds = await getUserBranchIds(session.user.tenantId, session.user.id);
  if (!branchIds?.length) return [];

  const allowed = new Set(branchIds);
  return all
    .filter((b) => allowed.has(b.id))
    .map((b) => ({ id: b.id, name: b.name, sapCode: b.sapCode }));
}

export async function listBranchesForPlanogramAction() {
  const { session } = await requirePlanogramAccess();
  return listScopedPlanogramBranches(session);
}

export async function getPlanogramIndexAction() {
  const { session } = await requirePlanogramAccess();
  const branches = await listScopedPlanogramBranches(session);
  return planogramService.getPlanogramIndex(session.user.tenantId, branches);
}

export async function listPlanogramAction(branchId: string) {
  const { session, canManage } = await requirePlanogramAccess();

  const branchIds = await getUserBranchIds(session.user.tenantId, session.user.id);
  const hasFullAccess =
    canManage || hasPermission(session.user.permissions, "branches.manage");

  if (!hasFullAccess && branchIds?.length && !branchIds.includes(branchId)) {
    return { error: "Branch not in your area of responsibility" as const, rows: [] };
  }

  const [rows, summary] = await Promise.all([
    planogramService.listPlanogram(session.user.tenantId, branchId),
    planogramService.getBranchSummary(session.user.tenantId, branchId),
  ]);
  return { rows, summary, canManage };
}

export async function listActiveModelsForPlanogramAction(branchId: string) {
  const session = await requirePlanogramManage();
  return planogramService.listActiveModelsForAdd(session.user.tenantId, branchId);
}

const addSchema = z.object({
  branchId: z.string().min(1),
  modelId: z.string().min(1),
  daysThreshold: z.number().int().min(1).optional(),
});

export async function addPlanogramModelAction(input: unknown) {
  const session = await requirePlanogramManage();
  const parsed = addSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid input" };

  try {
    await planogramService.addModel({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      ...parsed.data,
    });
    revalidatePlanogram(parsed.data.branchId);
    return { success: true as const };
  } catch (e) {
    if (e instanceof PlanogramModelNotAllowedError) {
      return { error: e.message, emptyReason: e.emptyReason };
    }
    return { error: e instanceof Error ? e.message : "Failed to add model" };
  }
}

const addBulkSchema = z.object({
  branchId: z.string().min(1),
  modelIds: z.array(z.string().min(1)).min(1),
  daysThreshold: z.number().int().min(1).optional(),
});

export async function addPlanogramModelsAction(input: unknown) {
  const session = await requirePlanogramManage();
  const parsed = addBulkSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid input" };

  try {
    const result = await planogramService.addModels({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      branchId: parsed.data.branchId,
      modelIds: parsed.data.modelIds,
      daysThreshold: parsed.data.daysThreshold,
    });

    if (result.added > 0) {
      revalidatePlanogram(parsed.data.branchId);
    }

    return {
      success: true as const,
      added: result.added,
      errors: result.errors,
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to add models" };
  }
}

const updateMaxQtySchema = z.object({
  planogramId: z.string().min(1),
  branchId: z.string().min(1),
  maxQty: z.number().int().min(1),
});

export async function updatePlanogramMaxQtyAction(input: unknown) {
  const session = await requirePlanogramManage();
  const parsed = updateMaxQtySchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid input" };

  try {
    await planogramService.updateMaxQty({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      planogramId: parsed.data.planogramId,
      maxQty: parsed.data.maxQty,
    });
    revalidatePlanogram(parsed.data.branchId);
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to update Max Qty" };
  }
}

const updateMilSchema = z.object({
  branchId: z.string().min(1),
  modelId: z.string().min(1),
  daysThreshold: z.number().int().min(1),
});

export async function updatePlanogramMilAction(input: unknown) {
  const session = await requirePlanogramManage();
  const parsed = updateMilSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid input" };

  try {
    await planogramService.updateMilDays({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      ...parsed.data,
    });
    revalidatePlanogram(parsed.data.branchId);
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to update MIL" };
  }
}

export async function listAllowedModelsForBranchAction(branchId: string) {
  const session = await requirePlanogramManage();
  return planogramService.listAllowedModelsForBranch(session.user.tenantId, branchId);
}

export async function listModelCandidatesForAllowedListAction(branchId: string) {
  const session = await requirePlanogramManage();
  return planogramService.listModelCandidatesForAllowedList(session.user.tenantId, branchId);
}

const addAllowedModelSchema = z.object({
  branchId: z.string().min(1),
  modelId: z.string().min(1),
});

export async function addAllowedModelAction(input: unknown) {
  const session = await requirePlanogramManage();
  const parsed = addAllowedModelSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid input" };

  try {
    await planogramService.addAllowedModel({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      ...parsed.data,
    });
    revalidatePlanogram(parsed.data.branchId);
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to add allowed model" };
  }
}

const removeAllowedModelSchema = z.object({
  branchId: z.string().min(1),
  modelId: z.string().min(1),
});

export async function removeAllowedModelAction(input: unknown) {
  const session = await requirePlanogramManage();
  const parsed = removeAllowedModelSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid input" };

  try {
    await planogramService.removeAllowedModel({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      ...parsed.data,
    });
    revalidatePlanogram(parsed.data.branchId);
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to remove allowed model" };
  }
}

const setAllowedModelsSchema = z.object({
  branchId: z.string().min(1),
  modelIds: z.array(z.string().min(1)),
});

export async function setAllowedModelsForBranchAction(input: unknown) {
  const session = await requirePlanogramManage();
  const parsed = setAllowedModelsSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid input" };

  try {
    await planogramService.setAllowedModelsForBranch({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      ...parsed.data,
    });
    revalidatePlanogram(parsed.data.branchId);
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to update allowed models" };
  }
}

export async function removePlanogramModelAction(planogramId: string, branchId: string) {
  const session = await requirePlanogramManage();

  try {
    await planogramService.removeModel({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      planogramId,
    });
    revalidatePlanogram(branchId);
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to remove model" };
  }
}

const removeBulkSchema = z.object({
  branchId: z.string().min(1),
  planogramIds: z.array(z.string().min(1)).min(1).max(1000),
});

export async function removePlanogramModelsAction(input: unknown) {
  const session = await requirePlanogramManage();
  const parsed = removeBulkSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid input" };

  try {
    const result = await planogramService.removeModels({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      branchId: parsed.data.branchId,
      planogramIds: parsed.data.planogramIds,
    });
    if (result.removed > 0) revalidatePlanogram(parsed.data.branchId);
    return { success: true as const, removed: result.removed, errors: result.errors };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to remove models" };
  }
}
