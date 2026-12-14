import type { Prisma } from "@prisma/client";

import { marketSurveyBranchWhere } from "@/features/competitors/services/competitor-scope";
import { prisma } from "@/lib/database/client";

const observationInclude = {
  competitor: { select: { id: true, name: true, recordStatus: true } },
  branch: { select: { id: true, name: true, sapCode: true } },
  competitorBrand: { select: { id: true, name: true } },
  competitorModel: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true, email: true } },
} as const;

export type CompetitorObservationListItem = Prisma.CompetitorObservationGetPayload<{
  include: typeof observationInclude;
}>;

export interface CompetitorListFilter {
  branchId?: string | null;
  competitorBrandId?: string | null;
  competitorName?: string | null;
  from?: Date | null;
  to?: Date | null;
  /**
   * Area-of-responsibility branch ids.
   * `null` or omitted = every branch. `[]` = no rows.
   */
  scopedBranchIds?: string[] | null;
}

export interface CompetitorObservationCreateData {
  competitorId: string;
  competitorName: string;
  branchId: string;
  competitorBrandId?: string | null;
  competitorModelId?: string | null;
  brandName?: string | null;
  modelName?: string | null;
  category?: string | null;
  quantity?: number | null;
  price?: number | null;
  promotion?: string | null;
  notes?: string | null;
  batchId?: string | null;
  observedAt: Date;
  createdById: string;
}

export type CompetitorObservationUpdateData = Omit<
  CompetitorObservationCreateData,
  "createdById" | "batchId"
>;

function toCreateData(
  tenantId: string,
  data: CompetitorObservationCreateData,
): Prisma.CompetitorObservationUncheckedCreateInput {
  return {
    tenantId,
    competitorId: data.competitorId,
    competitorName: data.competitorName,
    branchId: data.branchId,
    competitorBrandId: data.competitorBrandId ?? null,
    competitorModelId: data.competitorModelId ?? null,
    brandName: data.brandName ?? null,
    modelName: data.modelName ?? null,
    category: data.category ?? null,
    quantity: data.quantity ?? null,
    price: data.price ?? null,
    promotion: data.promotion ?? null,
    notes: data.notes ?? null,
    batchId: data.batchId ?? null,
    observedAt: data.observedAt,
    createdById: data.createdById,
  };
}

function buildWhere(
  tenantId: string,
  filter: CompetitorListFilter = {},
): Prisma.CompetitorObservationWhereInput {
  const where: Prisma.CompetitorObservationWhereInput = { tenantId };

  if (filter.scopedBranchIds != null) {
    Object.assign(where, marketSurveyBranchWhere(filter.scopedBranchIds));
  }

  if (filter.branchId) {
    const scope = filter.scopedBranchIds;
    where.branchId =
      scope != null && !scope.includes(filter.branchId) ? { in: [] } : filter.branchId;
  }

  if (filter.competitorBrandId) {
    where.competitorBrandId = filter.competitorBrandId;
  }

  if (filter.competitorName?.trim()) {
    where.competitorName = {
      contains: filter.competitorName.trim(),
      mode: "insensitive",
    };
  }

  if (filter.from || filter.to) {
    where.observedAt = {};
    if (filter.from) where.observedAt.gte = filter.from;
    if (filter.to) where.observedAt.lte = filter.to;
  }

  return where;
}

export const competitorRepository = {
  list(tenantId: string, filter: CompetitorListFilter = {}) {
    return prisma.competitorObservation.findMany({
      where: buildWhere(tenantId, filter),
      include: observationInclude,
      orderBy: [{ observedAt: "desc" }, { createdAt: "desc" }],
    });
  },

  findById(tenantId: string, id: string) {
    return prisma.competitorObservation.findFirst({
      where: { id, tenantId },
      include: observationInclude,
    });
  },

  create(tenantId: string, data: CompetitorObservationCreateData) {
    return prisma.competitorObservation.create({
      data: toCreateData(tenantId, data),
      include: observationInclude,
    });
  },

  /** Saves every observation of one request together: all or none. */
  createMany(tenantId: string, rows: CompetitorObservationCreateData[]) {
    return prisma.$transaction(
      rows.map((data) =>
        prisma.competitorObservation.create({
          data: toCreateData(tenantId, data),
          include: observationInclude,
        }),
      ),
    );
  },

  update(tenantId: string, id: string, data: CompetitorObservationUpdateData) {
    return prisma.competitorObservation.update({
      where: { id },
      data: {
        competitorId: data.competitorId,
        competitorName: data.competitorName,
        branchId: data.branchId,
        competitorBrandId: data.competitorBrandId ?? null,
        competitorModelId: data.competitorModelId ?? null,
        brandName: data.brandName ?? null,
        modelName: data.modelName ?? null,
        category: data.category ?? null,
        quantity: data.quantity ?? null,
        price: data.price ?? null,
        promotion: data.promotion ?? null,
        notes: data.notes ?? null,
        observedAt: data.observedAt,
      },
      include: observationInclude,
    });
  },

  delete(tenantId: string, id: string) {
    return prisma.competitorObservation.deleteMany({
      where: { id, tenantId },
    });
  },

  async getKpis(tenantId: string, scopedBranchIds: string[] | null) {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const baseWhere: Prisma.CompetitorObservationWhereInput = {
      tenantId,
      ...marketSurveyBranchWhere(scopedBranchIds),
    };

    const [entriesThisMonth, distinctRows, avgAgg] = await Promise.all([
      prisma.competitorObservation.count({
        where: { ...baseWhere, observedAt: { gte: monthStart } },
      }),
      prisma.competitorObservation.findMany({
        where: baseWhere,
        select: { competitorId: true },
        distinct: ["competitorId"],
      }),
      prisma.competitorObservation.aggregate({
        where: { ...baseWhere, price: { not: null } },
        _avg: { price: true },
      }),
    ]);

    const avgPrice = avgAgg._avg.price;
    return {
      entriesThisMonth,
      distinctCompetitors: distinctRows.length,
      avgPrice: avgPrice != null ? Number(avgPrice) : null,
    };
  },
};
