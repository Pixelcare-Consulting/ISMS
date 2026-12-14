"use server";

import { revalidatePath } from "next/cache";

import { competitorService } from "@/features/competitors/services/competitor.service";
import {
  createCompetitorObservationRequestSchema,
  updateCompetitorObservationSchema,
} from "@/features/competitors/schemas/competitor.schema";
import {
  requirePermission,
  requireTenantSetupAdminOrAnyPermission,
} from "@/lib/auth/permissions";

function revalidateCompetitors() {
  revalidatePath("/competitors");
}

function requireCompetitorView() {
  return requireTenantSetupAdminOrAnyPermission(["competitors.view"]);
}

export async function listCompetitorObservationsAction(filter?: {
  branchId?: string | null;
  competitorBrandId?: string | null;
  competitorName?: string | null;
}) {
  const session = await requireCompetitorView();
  return competitorService.list(
    session.user.tenantId,
    session.user.id,
    session.user.permissions,
    {
      branchId: filter?.branchId ?? null,
      competitorBrandId: filter?.competitorBrandId ?? null,
      competitorName: filter?.competitorName ?? null,
    },
  );
}

export async function getCompetitorKpisAction() {
  const session = await requireCompetitorView();
  return competitorService.getKpis(
    session.user.tenantId,
    session.user.id,
    session.user.permissions,
  );
}

export async function listCompetitorFormOptionsAction() {
  const session = await requireCompetitorView();
  return competitorService.listFormOptions(
    session.user.tenantId,
    session.user.id,
    session.user.permissions,
  );
}

/** One Market Survey request: competitor, branch and date once, with one or more brand lines. */
export async function createCompetitorObservationsAction(input: unknown) {
  const session = await requirePermission("competitors.manage");
  const parsed = createCompetitorObservationRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { error: observationIssueMessage(parsed.error.issues[0]) };
  }

  try {
    const observations = await competitorService.createRequest({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      ...parsed.data,
    });
    revalidateCompetitors();
    return { success: true as const, observations };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to save observations" };
  }
}

/** Points at the brand line an error came from, e.g. "Observation 2: Quantity is required". */
function observationIssueMessage(issue: { message: string; path: PropertyKey[] } | undefined) {
  if (!issue) return "Invalid input";
  const [root, index] = issue.path;
  if (root === "items" && typeof index === "number") {
    return `Observation ${index + 1}: ${issue.message}`;
  }
  return issue.message;
}

export async function updateCompetitorObservationAction(input: unknown) {
  const session = await requirePermission("competitors.manage");
  const parsed = updateCompetitorObservationSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  try {
    const observation = await competitorService.update({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      ...parsed.data,
    });
    revalidateCompetitors();
    return { success: true as const, observation };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to update observation" };
  }
}

export async function deleteCompetitorObservationAction(id: string) {
  const session = await requirePermission("competitors.manage");
  try {
    await competitorService.delete({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      id,
    });
    revalidateCompetitors();
    return { success: true as const, id };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to delete observation" };
  }
}
