import { randomUUID } from "node:crypto";

import { auditService } from "@/features/audit/services/audit.service";
import {
  competitorRepository,
  type CompetitorListFilter,
  type CompetitorObservationListItem,
} from "@/features/competitors/repositories/competitor.repository";
import {
  createCompetitorObservationRequestSchema,
  updateCompetitorObservationSchema,
  type CreateCompetitorObservationRequestInput,
  type UpdateCompetitorObservationInput,
} from "@/features/competitors/schemas/competitor.schema";
import {
  isMarketSurveyUnrestricted,
  resolveMarketSurveyBranchScope,
} from "@/features/competitors/services/competitor-scope";
import { branchRepository } from "@/features/branches/repositories/branch.repository";
import { getUserBranchIds } from "@/lib/aor/scope";
import { prisma } from "@/lib/database/client";

export interface CompetitorObservationDto {
  id: string;
  competitorId: string;
  competitorName: string;
  branchId: string | null;
  competitorBrandId: string | null;
  competitorModelId: string | null;
  brandName: string | null;
  modelName: string | null;
  category: string | null;
  /** Null on observations logged before quantity was asked. */
  quantity: number | null;
  price: number | null;
  promotion: string | null;
  notes: string | null;
  /** Shared by observations logged together in one request. */
  batchId: string | null;
  observedAt: string;
  createdAt: string;
  updatedAt: string;
  branch: { id: string; name: string; sapCode: string } | null;
  competitorBrand: { id: string; name: string } | null;
  competitorModel: { id: string; name: string } | null;
  createdBy: { id: string; name: string | null; email: string };
}

export interface CompetitorKpis {
  entriesThisMonth: number;
  distinctCompetitors: number;
  avgPrice: number | null;
}

function toDto(row: CompetitorObservationListItem): CompetitorObservationDto {
  return {
    id: row.id,
    competitorId: row.competitorId,
    competitorName: row.competitorName,
    branchId: row.branchId,
    competitorBrandId: row.competitorBrandId,
    competitorModelId: row.competitorModelId,
    brandName: row.brandName,
    modelName: row.modelName,
    category: row.category,
    quantity: row.quantity,
    price: row.price != null ? Number(row.price) : null,
    promotion: row.promotion,
    notes: row.notes,
    batchId: row.batchId,
    observedAt: row.observedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    branch: row.branch,
    competitorBrand: row.competitorBrand,
    competitorModel: row.competitorModel,
    createdBy: row.createdBy,
  };
}

async function resolveScopedBranchIds(
  tenantId: string,
  userId: string,
  permissions: string[] | undefined,
): Promise<string[] | null> {
  const aorBranchIds = isMarketSurveyUnrestricted(permissions)
    ? null
    : await getUserBranchIds(tenantId, userId);
  return resolveMarketSurveyBranchScope(permissions, aorBranchIds);
}

function assertBranchInScope(branchId: string | null | undefined, scopedBranchIds: string[] | null) {
  if (!branchId || scopedBranchIds === null) return;
  if (!scopedBranchIds.includes(branchId)) {
    throw new Error("Branch is outside your area of responsibility");
  }
}

/** Writes stay inside the signed-in account's area of responsibility. */
async function assertAorBranch(tenantId: string, userId: string, branchId: string): Promise<void> {
  const branchIds = await getUserBranchIds(tenantId, userId);
  if (!branchIds?.includes(branchId)) {
    throw new Error("Branch is outside your area of responsibility");
  }
}

async function resolveActiveCompetitor(tenantId: string, competitorId: string) {
  const competitor = await prisma.competitor.findFirst({
    where: { id: competitorId, tenantId, recordStatus: "active" },
    select: { id: true, name: true },
  });
  if (!competitor) {
    throw new Error("Competitor not found or inactive");
  }
  return competitor;
}

async function resolveCompetitorBrand(
  tenantId: string,
  competitorBrandId: string,
): Promise<{ competitorBrandId: string; brandName: string }> {
  const brands = await resolveCompetitorBrands(tenantId, [competitorBrandId]);
  const brand = brands.get(competitorBrandId);
  if (!brand) throw new Error("Competitor brand not found or inactive");
  return { competitorBrandId: brand.id, brandName: brand.name };
}

/** Active brands by id. Throws when any requested brand is missing or inactive. */
async function resolveCompetitorBrands(
  tenantId: string,
  competitorBrandIds: string[],
): Promise<Map<string, { id: string; name: string }>> {
  const ids = [...new Set(competitorBrandIds)];
  const rows = await prisma.competitorBrand.findMany({
    where: { id: { in: ids }, tenantId, recordStatus: "active" },
    select: { id: true, name: true },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  if (ids.some((id) => !byId.has(id))) {
    throw new Error("Competitor brand not found or inactive");
  }
  return byId;
}

export const competitorService = {
  async list(
    tenantId: string,
    userId: string,
    permissions: string[] | undefined,
    filter: Omit<CompetitorListFilter, "scopedBranchIds"> = {},
  ) {
    const scopedBranchIds = await resolveScopedBranchIds(tenantId, userId, permissions);
    if (filter.branchId) {
      assertBranchInScope(filter.branchId, scopedBranchIds);
    }
    const rows = await competitorRepository.list(tenantId, {
      ...filter,
      scopedBranchIds,
    });
    return rows.map(toDto);
  },

  async getKpis(
    tenantId: string,
    userId: string,
    permissions: string[] | undefined,
  ): Promise<CompetitorKpis> {
    const scopedBranchIds = await resolveScopedBranchIds(tenantId, userId, permissions);
    return competitorRepository.getKpis(tenantId, scopedBranchIds);
  },

  async listFormOptions(tenantId: string, userId: string, permissions: string[] | undefined) {
    const scopedBranchIds = await resolveScopedBranchIds(tenantId, userId, permissions);
    const [allBranches, brands, competitors] = await Promise.all([
      branchRepository.listByTenant(tenantId),
      prisma.competitorBrand.findMany({
        where: { tenantId, recordStatus: "active" },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.competitor.findMany({
        where: { tenantId, recordStatus: "active" },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
    ]);

    const branches =
      scopedBranchIds === null
        ? allBranches
        : allBranches.filter((b) => scopedBranchIds.includes(b.id));

    const aorIds = new Set((await getUserBranchIds(tenantId, userId)) ?? []);
    const toBranchOption = (b: (typeof allBranches)[number]) => ({
      id: b.id,
      name: b.name,
      sapCode: b.sapCode,
      label: `${b.name} (${b.sapCode})`,
    });

    return {
      branches: branches.map(toBranchOption),
      aorBranches: allBranches.filter((b) => aorIds.has(b.id)).map(toBranchOption),
      brands: brands.map((b) => ({
        id: b.id,
        name: b.name,
        label: b.name,
      })),
      competitors: competitors.map((c) => ({
        id: c.id,
        name: c.name,
        label: c.name,
      })),
    };
  },

  /**
   * Saves one Market Survey request: each brand line becomes its own observation,
   * sharing the competitor, branch, date, notes and a request id.
   */
  async createRequest(
    input: { tenantId: string; actorUserId: string } & CreateCompetitorObservationRequestInput,
  ) {
    const parsed = createCompetitorObservationRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const { items, ...header } = parsed.data;

    await assertAorBranch(input.tenantId, input.actorUserId, header.branchId);
    const competitor = await resolveActiveCompetitor(input.tenantId, header.competitorId);
    const brands = await resolveCompetitorBrands(
      input.tenantId,
      items.map((item) => item.competitorBrandId),
    );

    const batchId = randomUUID();
    const rows = await competitorRepository.createMany(
      input.tenantId,
      items.map((item) => ({
        competitorId: competitor.id,
        competitorName: competitor.name,
        branchId: header.branchId,
        competitorBrandId: item.competitorBrandId,
        competitorModelId: null,
        brandName: brands.get(item.competitorBrandId)?.name ?? null,
        modelName: item.modelName,
        category: item.category,
        quantity: item.quantity,
        price: item.price,
        promotion: item.promotion,
        notes: header.notes,
        batchId,
        observedAt: header.observedAt,
        createdById: input.actorUserId,
      })),
    );

    await auditService.log({
      tenantId: input.tenantId,
      userId: input.actorUserId,
      action: "competitor.created",
      entityType: "CompetitorObservation",
      entityId: rows[0]?.id ?? batchId,
      metadata: {
        competitorId: competitor.id,
        competitorName: competitor.name,
        batchId,
        observationIds: rows.map((row) => row.id),
        observationCount: rows.length,
      },
    });

    return rows.map(toDto);
  },

  async update(
    input: { tenantId: string; actorUserId: string } & UpdateCompetitorObservationInput,
  ) {
    const parsed = updateCompetitorObservationSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(parsed.error.issues[0]?.message ?? "Invalid input");
    }

    const existing = await competitorRepository.findById(input.tenantId, parsed.data.id);
    if (!existing) throw new Error("Observation not found");

    const aorBranchIds = await getUserBranchIds(input.tenantId, input.actorUserId);
    if (existing.branchId && !aorBranchIds?.includes(existing.branchId)) {
      throw new Error("Observation is outside your area of responsibility");
    }
    await assertAorBranch(input.tenantId, input.actorUserId, parsed.data.branchId);

    const competitor = await resolveActiveCompetitor(input.tenantId, parsed.data.competitorId);
    const brand = await resolveCompetitorBrand(input.tenantId, parsed.data.competitorBrandId);

    const row = await competitorRepository.update(input.tenantId, parsed.data.id, {
      competitorId: competitor.id,
      competitorName: competitor.name,
      branchId: parsed.data.branchId,
      competitorBrandId: brand.competitorBrandId,
      competitorModelId: null,
      brandName: brand.brandName,
      modelName: parsed.data.modelName,
      category: parsed.data.category,
      quantity: parsed.data.quantity,
      price: parsed.data.price,
      promotion: parsed.data.promotion,
      notes: parsed.data.notes,
      observedAt: parsed.data.observedAt,
    });

    await auditService.log({
      tenantId: input.tenantId,
      userId: input.actorUserId,
      action: "competitor.updated",
      entityType: "CompetitorObservation",
      entityId: row.id,
      metadata: { competitorId: row.competitorId, competitorName: row.competitorName },
    });

    return toDto(row);
  },

  async delete(input: { tenantId: string; actorUserId: string; id: string }) {
    const existing = await competitorRepository.findById(input.tenantId, input.id);
    if (!existing) throw new Error("Observation not found");

    const aorBranchIds = await getUserBranchIds(input.tenantId, input.actorUserId);
    if (existing.branchId && !aorBranchIds?.includes(existing.branchId)) {
      throw new Error("Observation is outside your area of responsibility");
    }

    await competitorRepository.delete(input.tenantId, input.id);

    await auditService.log({
      tenantId: input.tenantId,
      userId: input.actorUserId,
      action: "competitor.deleted",
      entityType: "CompetitorObservation",
      entityId: input.id,
      metadata: { competitorId: existing.competitorId, competitorName: existing.competitorName },
    });

    return { id: input.id };
  },
};
