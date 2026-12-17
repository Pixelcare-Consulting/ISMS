import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/database/client";

export interface CreateAuditLogInput {
  tenantId: string;
  userId?: string;
  action: string;
  entityType: string;
  entityId?: string;
  metadata?: Prisma.InputJsonValue;
}

export type AuditLogListSort = "createdAt" | "user" | "action" | "entityType";
export type AuditLogListSortDir = "asc" | "desc";

export interface ListAuditLogsInput {
  tenantId: string;
  limit?: number;
  page?: number;
  action?: string;
  entityType?: string;
  userId?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  sort?: AuditLogListSort;
  sortDir?: AuditLogListSortDir;
}

function auditLogPrismaOrderBy(
  field: AuditLogListSort,
  dir: AuditLogListSortDir,
): Prisma.AuditLogOrderByWithRelationInput {
  switch (field) {
    case "user":
      return { user: { name: dir } };
    case "action":
      return { action: dir };
    case "entityType":
      return { entityType: dir };
    default:
      return { createdAt: dir };
  }
}

function parseDateBoundary(value: string, boundary: "start" | "end"): Date {
  const [year, month, day] = value.split("-").map(Number);
  if (boundary === "start") {
    return new Date(year, month - 1, day, 0, 0, 0, 0);
  }
  return new Date(year, month - 1, day, 23, 59, 59, 999);
}

export const auditLogRepository = {
  async create(input: CreateAuditLogInput) {
    return prisma.auditLog.create({
      data: {
        tenantId: input.tenantId,
        userId: input.userId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        metadata: input.metadata,
      },
    });
  },

  /** Bulk path for importers — one insert instead of one round trip per row. */
  async createMany(inputs: CreateAuditLogInput[]) {
    if (inputs.length === 0) return { count: 0 };
    return prisma.auditLog.createMany({
      data: inputs.map((input) => ({
        tenantId: input.tenantId,
        userId: input.userId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        metadata: input.metadata,
      })),
    });
  },

  /** Rows of the given actions on these entities, oldest first, with the acting user. */
  async listForEntities(input: {
    tenantId: string;
    entityType: string;
    entityIds: readonly string[];
    actions: readonly string[];
  }) {
    if (input.entityIds.length === 0 || input.actions.length === 0) return [];
    return prisma.auditLog.findMany({
      where: {
        tenantId: input.tenantId,
        entityType: input.entityType,
        entityId: { in: [...input.entityIds] },
        action: { in: [...input.actions] },
      },
      orderBy: { createdAt: "asc" },
      select: {
        entityId: true,
        action: true,
        createdAt: true,
        metadata: true,
        user: { select: { name: true, email: true } },
      },
    });
  },

  async listByTenant(tenantId: string, limit = 50) {
    return prisma.auditLog.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  },

  async listForTenant(input: ListAuditLogsInput) {
    const limit = input.limit ?? 25;
    const page = Math.max(1, input.page ?? 1);
    const skip = (page - 1) * limit;

    const search = input.search?.trim();
    const createdAtFilter =
      input.dateFrom || input.dateTo
        ? {
            ...(input.dateFrom
              ? { gte: parseDateBoundary(input.dateFrom, "start") }
              : {}),
            ...(input.dateTo
              ? { lte: parseDateBoundary(input.dateTo, "end") }
              : {}),
          }
        : undefined;

    const where: Prisma.AuditLogWhereInput = {
      tenantId: input.tenantId,
      ...(input.action ? { action: input.action } : {}),
      ...(input.entityType ? { entityType: input.entityType } : {}),
      ...(input.userId ? { userId: input.userId } : {}),
      ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
      ...(search
        ? {
            OR: [
              { action: { contains: search, mode: "insensitive" } },
              { entityType: { contains: search, mode: "insensitive" } },
              {
                user: {
                  OR: [
                    { name: { contains: search, mode: "insensitive" } },
                    { email: { contains: search, mode: "insensitive" } },
                  ],
                },
              },
            ],
          }
        : {}),
    };

    const orderBy = input.sort
      ? auditLogPrismaOrderBy(input.sort, input.sortDir ?? "desc")
      : { createdAt: "desc" as const };

    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        include: {
          user: {
            select: { id: true, name: true, email: true },
          },
        },
      }),
      prisma.auditLog.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  },

  async listDistinctActions(tenantId: string) {
    const rows = await prisma.auditLog.findMany({
      where: { tenantId },
      distinct: ["action"],
      select: { action: true },
      orderBy: { action: "asc" },
    });
    return rows.map((row) => row.action);
  },

  async listDistinctEntityTypes(tenantId: string) {
    const rows = await prisma.auditLog.findMany({
      where: { tenantId },
      distinct: ["entityType"],
      select: { entityType: true },
      orderBy: { entityType: "asc" },
    });
    return rows.map((row) => row.entityType);
  },

  findOlderThan(tenantId: string, before: Date, limit: number) {
    return prisma.auditLog.findMany({
      where: { tenantId, createdAt: { lt: before } },
      orderBy: { createdAt: "asc" },
      take: limit,
    });
  },

  deleteByIds(tenantId: string, ids: string[]) {
    if (ids.length === 0) {
      return Promise.resolve({ count: 0 });
    }
    return prisma.auditLog.deleteMany({
      where: { tenantId, id: { in: ids } },
    });
  },
};
