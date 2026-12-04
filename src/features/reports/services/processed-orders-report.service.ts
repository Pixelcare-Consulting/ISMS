import { WORKBOOK_PROCESSED_ORDERS_HEADERS } from "@/features/reports/constants/report-headers";
import {
  emptyReportOrgColumns,
  loadReportOrgColumns,
  reportOrgCells,
  type ReportOrgColumns,
} from "@/features/reports/lib/report-org-columns";
import { prisma } from "@/lib/database/client";
import { buildCsvContent } from "@/lib/shared/csv";

export interface ProcessedOrdersReportFilters {
  processedFrom?: Date;
  processedTo?: Date;
  branchIds?: string[];
  /** Optional search used by the direct download URL. */
  q?: string;
}

function formatDate(value: Date | null | undefined): string {
  if (!value) return "";
  return value.toISOString().slice(0, 10);
}

function formatDateTime(value: Date | null | undefined): string {
  if (!value) return "";
  return value.toISOString().replace("T", " ").slice(0, 19);
}

function personName(user: { name: string | null; email: string } | null | undefined): string {
  if (!user) return "";
  const name = user.name?.trim() ?? "";
  return name.length > 0 ? name : user.email;
}

function totalCbmText(cbm: { toString(): string } | number | null | undefined, qty: number): string {
  if (cbm == null) return "";
  const perUnit = typeof cbm === "number" ? cbm : Number(cbm.toString());
  if (!(perUnit > 0)) return "";
  return (perUnit * qty).toFixed(4);
}

function orderWhere(tenantId: string, filters: ProcessedOrdersReportFilters) {
  const q = filters.q?.trim();
  return {
    tenantId,
    status: "approved" as const,
    processedAt: {
      not: null,
      ...(filters.processedFrom ? { gte: filters.processedFrom } : {}),
      ...(filters.processedTo ? { lte: filters.processedTo } : {}),
    },
    ...(filters.branchIds ? { branchId: { in: filters.branchIds } } : {}),
    ...(q
      ? {
          OR: [
            { orderNumber: { contains: q, mode: "insensitive" as const } },
            { branch: { name: { contains: q, mode: "insensitive" as const } } },
            {
              details: {
                some: { model: { skuCode: { contains: q, mode: "insensitive" as const } } },
              },
            },
          ],
        }
      : {}),
  };
}

type SpaSource = {
  id: string;
  approvedBy: { name: string | null; email: string } | null;
};

type SpaApproval = { name: string; approvedAt: Date | null };

/** Latest SP/SPA approval on the order. Falls back to the order approver when that level has no user. */
async function loadSpaApprovals(orders: readonly SpaSource[]): Promise<Map<string, SpaApproval>> {
  const result = new Map<string, SpaApproval>();
  if (orders.length === 0) return result;

  const spLevels = await prisma.branchOrderApprovalLevel.findMany({
    where: {
      orderId: { in: orders.map((order) => order.id) },
      roleSlug: { in: ["sp", "spa"] },
      approvedAt: { not: null },
    },
    select: { orderId: true, approvedAt: true, approvedById: true },
  });

  const spLevelByOrder = new Map<string, { approvedAt: Date; approvedById: string | null }>();
  for (const level of spLevels) {
    const existing = spLevelByOrder.get(level.orderId);
    if (!existing || level.approvedAt! > existing.approvedAt) {
      spLevelByOrder.set(level.orderId, {
        approvedAt: level.approvedAt!,
        approvedById: level.approvedById,
      });
    }
  }

  const spaUserIds = [
    ...new Set(spLevels.map((level) => level.approvedById).filter((id): id is string => Boolean(id))),
  ];
  const spaUsers =
    spaUserIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: spaUserIds } },
          select: { id: true, name: true, email: true },
        })
      : [];
  const spaUserById = new Map(spaUsers.map((user) => [user.id, user]));

  for (const order of orders) {
    const spLevel = spLevelByOrder.get(order.id);
    const spaUser = spLevel?.approvedById ? spaUserById.get(spLevel.approvedById) : order.approvedBy;
    result.set(order.id, {
      name: personName(spaUser),
      approvedAt: spLevel?.approvedAt ?? null,
    });
  }

  return result;
}

export interface ProcessedOrdersReportRow {
  dateProcessed: string;
  dealerName: string;
  branch: string;
  brand: string;
  soNumber: string;
  skuCode: string;
  orderedQty: number;
  approvedQty: number;
  orderRemarks: string;
  spaRemarks: string;
  lastUpdatedBy: string;
  spaApprovedBy: string;
  spaApprovedAt: string;
  deliveryDueDate: string;
  /** Null when the model has no CBM configured. */
  totalCbm: number | null;
  /** The approved CSV's TOTAL CBM text: 4 decimals, blank when there's no CBM. */
  totalCbmText: string;
  area: string;
}

/**
 * Order mode of payment wins when the order stored one. Otherwise the dealer's.
 * ModeOfPayment has a name only.
 */
function paymentColumns(
  org: ReportOrgColumns,
  orderPaymentName: string | null | undefined,
): ReportOrgColumns {
  const override = orderPaymentName?.trim() ?? "";
  if (override.length === 0) return org;
  return { ...org, modeOfPayment: override };
}

export const processedOrdersReportService = {
  /**
   * One row per approved order line for the Stimulsoft dataset.
   * Those column names stay the short preview list. The CSV uses listWorkbookRows.
   */
  async listRows(
    tenantId: string,
    filters: ProcessedOrdersReportFilters = {},
  ): Promise<ProcessedOrdersReportRow[]> {
    const orders = await prisma.branchOrder.findMany({
      where: orderWhere(tenantId, filters),
      include: {
        branch: {
          include: {
            area: { select: { name: true, code: true } },
            branchArea: { select: { name: true } },
            dealer: { select: { name: true } },
          },
        },
        brand: { select: { name: true } },
        approvedBy: { select: { name: true, email: true } },
        createdBy: { select: { name: true, email: true } },
        details: {
          include: {
            model: {
              select: {
                skuCode: true,
                name: true,
                cbm: true,
                brand: { select: { name: true } },
              },
            },
          },
        },
      },
      orderBy: { processedAt: "desc" },
    });

    const spaByOrder = await loadSpaApprovals(orders);
    const rows: ProcessedOrdersReportRow[] = [];

    for (const order of orders) {
      const spa = spaByOrder.get(order.id);
      const areaName = order.branch.area?.name ?? order.branch.branchArea?.name ?? "";

      for (const detail of order.details) {
        const approvedQty = detail.approvedQty ?? detail.quantity;
        const cbmPerUnit = detail.model.cbm ? Number(detail.model.cbm) : 0;
        const cbmText = totalCbmText(detail.model.cbm, approvedQty);

        rows.push({
          dateProcessed: formatDate(order.processedAt),
          dealerName: order.branch.dealer?.name ?? "",
          branch: order.branch.name,
          brand: order.brand?.name ?? detail.model.brand?.name ?? "",
          soNumber: order.orderNumber,
          skuCode: detail.model.skuCode,
          orderedQty: detail.quantity,
          approvedQty,
          orderRemarks: order.notes ?? "",
          spaRemarks: order.spaRemarks ?? "",
          // BranchOrder has no updatedBy. Last updated user is the person who created the order.
          lastUpdatedBy: personName(order.createdBy),
          spaApprovedBy: spa?.name ?? "",
          spaApprovedAt: formatDateTime(spa?.approvedAt ?? order.processedAt),
          deliveryDueDate: formatDate(order.deliveryDueDate),
          totalCbm: cbmPerUnit > 0 ? Number((cbmPerUnit * approvedQty).toFixed(4)) : null,
          totalCbmText: cbmText,
          area: areaName,
        });
      }
    }

    return rows;
  },

  /** Workbook CSV rows. One row per detail on an approved order. Not the Stimulsoft dataset. */
  async listWorkbookRows(
    tenantId: string,
    filters: ProcessedOrdersReportFilters = {},
  ): Promise<string[][]> {
    const orders = await prisma.branchOrder.findMany({
      where: orderWhere(tenantId, filters),
      include: {
        branch: { select: { name: true } },
        brand: { select: { name: true } },
        modeOfPayment: { select: { name: true } },
        approvedBy: { select: { name: true, email: true } },
        createdBy: { select: { name: true, email: true } },
        details: {
          include: {
            model: {
              select: {
                skuCode: true,
                cbm: true,
                brand: { select: { name: true } },
              },
            },
          },
        },
      },
      orderBy: { processedAt: "desc" },
    });

    const [spaByOrder, orgByBranch] = await Promise.all([
      loadSpaApprovals(orders),
      loadReportOrgColumns(
        tenantId,
        orders.map((order) => order.branchId),
      ),
    ]);

    const rows: string[][] = [];
    for (const order of orders) {
      const spa = spaByOrder.get(order.id);
      const org = paymentColumns(
        orgByBranch.get(order.branchId) ?? emptyReportOrgColumns(),
        order.modeOfPayment?.name,
      );

      for (const detail of order.details) {
        const approvedQty = detail.approvedQty ?? detail.quantity;
        rows.push([
          formatDate(order.processedAt),
          org.dealerName,
          order.branch.name,
          order.brand?.name ?? detail.model.brand?.name ?? "",
          order.orderNumber,
          detail.model.skuCode,
          String(detail.quantity),
          String(approvedQty),
          order.notes ?? "",
          order.spaRemarks ?? "",
          // BranchOrder has no updatedBy. Last updated user is the person who created the order.
          personName(order.createdBy),
          spa?.name ?? "",
          formatDateTime(spa?.approvedAt ?? order.processedAt),
          formatDate(order.deliveryDueDate),
          totalCbmText(detail.model.cbm, approvedQty),
          ...reportOrgCells(org),
        ]);
      }
    }

    return rows;
  },

  async generateCsv(tenantId: string, filters: ProcessedOrdersReportFilters = {}) {
    const rows = await this.listWorkbookRows(tenantId, filters);
    return buildCsvContent([...WORKBOOK_PROCESSED_ORDERS_HEADERS], rows);
  },
};
