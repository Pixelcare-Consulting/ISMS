import { auditService } from "@/features/audit/services/audit.service";
import {
  competitorRepository,
  type CompetitorListFilter,
  type CompetitorObservationListItem,
} from "@/features/competitors/repositories/competitor.repository";
import {
  createCompetitorObservationSchema,
  updateCompetitorObservationSchema,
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
  price: number | null;
  promotion: string | null;
  notes: string | null;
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
    price: row.price != null ? Number(row.price) : null,
    promotion: row.promotion,
    notes: row.notes,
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
  const brand = await prisma.competitorBrand.findFirst({
    where: { id: competitorBrandId, tenantId, recordStatus: "active" },
    select: { id: true, name: true },
  });
  if (!brand) throw new Error("Competitor brand not found or inactive");
  return { competitorBrandId: brand.id, brandName: brand.name };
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

  async create(input: {
    tenantId: string;
    actorUserId: string;
    competitorId: string;
    branchId: string;
    competitorBrandId: string;
    modelName: string;
    category: string;
    price: number;
    promotion?: string | null;
    notes?: string | null;
    observedAt: Date;
  }) {
    const parsed = createCompetitorObservationSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(parsed.error.issues[0]?.message ?? "Invalid input");
    }

    await assertAorBranch(input.tenantId, input.actorUserId, parsed.data.branchId);
    const competitor = await resolveActiveCompetitor(input.tenantId, parsed.data.competitorId);
    const brand = await resolveCompetitorBrand(input.tenantId, parsed.data.competitorBrandId);

    const row = await competitorRepository.create(input.tenantId, {
      competitorId: competitor.id,
      competitorName: competitor.name,
      branchId: parsed.data.branchId,
      competitorBrandId: brand.competitorBrandId,
      competitorModelId: null,
      brandName: brand.brandName,
      modelName: parsed.data.modelName,
      category: parsed.data.category,
      price: parsed.data.price,
      promotion: parsed.data.promotion,
      notes: parsed.data.notes,
      observedAt: parsed.data.observedAt,
      createdById: input.actorUserId,
    });

    await auditService.log({
      tenantId: input.tenantId,
      userId: input.actorUserId,
      action: "competitor.created",
      entityType: "CompetitorObservation",
      entityId: row.id,
      metadata: { competitorId: row.competitorId, competitorName: row.competitorName },
    });

    return toDto(row);
  },

  async update(input: {
    tenantId: string;
    actorUserId: string;
    id: string;
    competitorId: string;
    branchId: string;
    competitorBrandId: string;
    modelName: string;
    category: string;
    price: number;
    promotion?: string | null;
    notes?: string | null;
    observedAt: Date;
  }) {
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
