import type { BranchOrderStatus } from "@prisma/client";

import { WORKBOOK_PROCESSED_ORDERS_HEADERS } from "@/features/reports/constants/report-headers";
import {
  emptyReportOrgColumns,
  loadReportOrgColumns,
  reportOrgCells,
  type ReportOrgColumns,
} from "@/features/reports/lib/report-org-columns";
import { reportDate, reportDateTime } from "@/features/reports/lib/report-display";
import { prisma } from "@/lib/database/client";
import { buildCsvContent } from "@/lib/shared/csv";
import { workflowStatusLabel } from "@/features/logistics/constants/workflow-codes";
import { orderSapDocNumberText } from "@/features/orders/constants/order-sap-doc-type";
import { getOrderStatusLabel } from "@/features/orders/constants/order-workflow";
import { splitOrderLines } from "@/features/sap/services/sap-order-split";

export interface ProcessedOrdersReportFilters {
  processedFrom?: Date;
  processedTo?: Date;
  branchIds?: string[];
  /** Optional search used by the direct download URL. */
  q?: string;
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

/** `SO-97580`, or `SO-101, 102` for an order split at 30 units. */
const SAP_DOC_REF = /^(ITR|SO)-(\d+(?:, \d+)*)$/;

/** `ITR 12345` or `SO 97580`. Blank when SAP has no document. */
export function processedOrderSapDocument(order: {
  sapDocType?: string | null;
  sapDocNum?: number | null;
  sapDocNums?: number[];
  sapDocRef?: string | null;
}): string {
  const type = order.sapDocType?.trim() ?? "";
  if (type.length > 0 && order.sapDocNum != null) {
    return `${type} ${orderSapDocNumberText({ sapDocNum: order.sapDocNum, sapDocNums: order.sapDocNums })}`;
  }
  const match = SAP_DOC_REF.exec(order.sapDocRef?.trim() ?? "");
  if (!match?.[1] || !match[2]) return "";
  return `${match[1]} ${match[2]}`;
}

/** One report row of an order line: the SAP document it went on, with its units there. */
export interface ProcessedOrderLinePart {
  /** `ITR 12345` or `SO 97580`. One document only, blank when SAP has none. */
  sapDocument: string;
  /** Ordered units. The full line on its first part, 0 on the parts after it. */
  orderedQty: number;
  /** Approved units on this document. */
  approvedQty: number;
}

/**
 * Each order line split by SAP document, so every row names one ITR or SO.
 * An order over 30 units was posted as several documents (`splitOrderLines`, lines by id,
 * zero-quantity lines left out); the same split here puts each line on its own document,
 * and a line that straddled two documents becomes two rows. Orders with one document, or
 * whose stored documents do not match the split, keep the order's document on every line.
 */
export function processedOrderLineParts(
  order: {
    sapDocType?: string | null;
    sapDocNum?: number | null;
    sapDocNums?: number[];
    sapDocRef?: string | null;
  },
  details: readonly { id: string; quantity: number; approvedQty: number | null }[],
): Map<string, ProcessedOrderLinePart[]> {
  const result = new Map<string, ProcessedOrderLinePart[]>();
  const approved = (detail: { quantity: number; approvedQty: number | null }) =>
    detail.approvedQty ?? detail.quantity;
  const whole = () => {
    const sapDocument = processedOrderSapDocument(order);
    for (const detail of details) {
      result.set(detail.id, [
        { sapDocument, orderedQty: detail.quantity, approvedQty: approved(detail) },
      ]);
    }
    return result;
  };

  const docNums = order.sapDocNums ?? [];
  const type = order.sapDocType?.trim() || SAP_DOC_REF.exec(order.sapDocRef?.trim() ?? "")?.[1] || "";
  if (docNums.length <= 1 || type.length === 0) return whole();

  // `details` must come in id order, as the SAP post read them.
  const posted = details
    .map((detail) => ({ id: detail.id, quantity: approved(detail) }))
    .filter((line) => line.quantity > 0);
  const parts = splitOrderLines(posted);
  if (parts.length !== docNums.length) return whole();

  parts.forEach((lines, index) => {
    for (const line of lines) {
      const list = result.get(line.id) ?? [];
      list.push({ sapDocument: `${type} ${docNums[index]}`, orderedQty: 0, approvedQty: line.quantity });
      result.set(line.id, list);
    }
  });
  for (const detail of details) {
    const list = result.get(detail.id);
    if (list?.length) {
      list[0].orderedQty = detail.quantity;
    } else {
      // Approved at 0: on no SAP document.
      result.set(detail.id, [{ sapDocument: "", orderedQty: detail.quantity, approvedQty: 0 }]);
    }
  }
  return result;
}

/** Line text first, then the order-level text; blanks dropped, the same text printed once. */
function joinLineAndOrderRemarks(
  lineText: string | null | undefined,
  orderText: string | null | undefined,
): string {
  const parts = [lineText, orderText].map((text) => text?.trim() ?? "").filter(Boolean);
  return [...new Set(parts)].join(" | ");
}

/**
 * ORDER REMARKS cell: the line's remarks, then the order note. Requesters put the dealer's
 * PO number in either one, and SPAs copy it from here into SAP.
 */
const processedOrderRemarks = joinLineAndOrderRemarks;

/**
 * SPA REMARKS cell: the SP note typed on the line in the approval worksheet, then the final
 * approval comment. SPAs explain short or zero approvals in the line note, which the order
 * fill rate report reads.
 */
const processedOrderSpaRemarks = joinLineAndOrderRemarks;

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
  /** `ITR 12345` or `SO 97580`. Blank when SAP has no document. */
  sapDocument: string;
  /** Delivery receipt number. Blank until the order's delivery has one. */
  drNumber: string;
  /** Units of this model on that delivery. Null until a DR number exists. */
  drQty: number | null;
  /** Where the order is now: {@link processedOrderStatus}. */
  status: string;
  skuCode: string;
  orderedQty: number;
  approvedQty: number;
  /** The line's purchase order number. Blank when it has none. */
  poNumber: string;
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

/** Delivery status from Organization → Status settings (`delivery_workflow`). */
type DeliveryStatusCode = { code: string; name: string };

/** The order's delivery: its status, and the receipt once it has a DR number. */
type OrderDelivery = {
  status: DeliveryStatusCode;
  /** Blank until SAP gives the delivery a DR number. */
  drNumber: string;
  /** Units of each model that arrived on that delivery. */
  qtyBySku: Map<string, number>;
};

/**
 * STATUS cell: one current status for the order and its delivery. Once approval opens a
 * delivery, the delivery's status (Approved, Pending acceptance, Partially accepted, ...)
 * is the furthest step, named as on the Deliveries page. Before that, the order's own status.
 */
export function processedOrderStatus(
  orderStatus: BranchOrderStatus,
  deliveryStatus: DeliveryStatusCode | null | undefined,
): string {
  if (deliveryStatus) return workflowStatusLabel(deliveryStatus);
  return getOrderStatusLabel(orderStatus);
}

/** One delivery per order (`@@unique([tenantId, orderId])`). Orders without one are left out. */
async function loadOrderDeliveries(tenantId: string, orderIds: string[]): Promise<Map<string, OrderDelivery>> {
  const result = new Map<string, OrderDelivery>();
  if (orderIds.length === 0) return result;

  const deliveries = await prisma.branchDelivery.findMany({
    where: { tenantId, orderId: { in: orderIds } },
    select: {
      orderId: true,
      drNo: true,
      statusCode: { select: { code: true, name: true } },
      lines: {
        select: { serialNumber: { select: { model: { select: { skuCode: true } } } } },
      },
    },
  });

  for (const delivery of deliveries) {
    if (!delivery.orderId) continue;
    const qtyBySku = new Map<string, number>();
    for (const line of delivery.lines) {
      const sku = line.serialNumber.model.skuCode;
      qtyBySku.set(sku, (qtyBySku.get(sku) ?? 0) + 1);
    }
    result.set(delivery.orderId, {
      status: delivery.statusCode,
      drNumber: delivery.drNo?.trim() ?? "",
      qtyBySku,
    });
  }
  return result;
}

/** DR cells stay blank (qty null) until the order's delivery has a DR number. */
function deliveryDrForSku(
  delivery: OrderDelivery | undefined,
  skuCode: string,
): { drNumber: string; drQty: number | null } {
  if (!delivery || delivery.drNumber.length === 0) return { drNumber: "", drQty: null };
  return { drNumber: delivery.drNumber, drQty: delivery.qtyBySku.get(skuCode) ?? 0 };
}

export type ProcessedOrdersWorkbookSource = {
  processedAt: Date | null;
  branchName: string;
  brandName: string;
  orderNumber: string;
  /** One document for this row. When set, the sapDoc* fields below are not read. */
  sapDocument?: string;
  sapDocType: string | null;
  sapDocNum: number | null;
  sapDocNums?: number[];
  sapDocRef: string | null;
  /** Blank, with `drQty` null, until the order's delivery has a DR number. */
  drNumber: string;
  drQty: number | null;
  /** STATUS cell, from {@link processedOrderStatus}. */
  status: string;
  skuCode: string;
  quantity: number;
  approvedQty: number;
  /** The line's purchase order number (`BranchOrderDetail.poNumber`). */
  poNumber: string | null;
  notes: string | null;
  lineRemarks: string | null;
  /** The line's SP note (`BranchOrderDetail.spRemarks`). */
  lineSpRemarks: string | null;
  /** The final approval comment (`BranchOrder.spaRemarks`). */
  spaRemarks: string | null;
  createdBy: { name: string | null; email: string } | null;
  spaName: string;
  spaApprovedAt: Date | null;
  deliveryDueDate: Date | null;
  cbm: { toString(): string } | number | null;
  org: ReportOrgColumns;
};

/** One workbook row in {@link WORKBOOK_PROCESSED_ORDERS_HEADERS} order. */
export function processedOrdersWorkbookCells(source: ProcessedOrdersWorkbookSource): string[] {
  const cells = [
    reportDate(source.processedAt),
    source.org.dealerName,
    source.branchName,
    source.brandName,
    source.orderNumber,
    source.sapDocument ?? processedOrderSapDocument(source),
    source.drNumber,
    source.drQty == null ? "" : String(source.drQty),
    source.status,
    source.skuCode,
    String(source.quantity),
    String(source.approvedQty),
    source.poNumber ?? "",
    processedOrderRemarks(source.lineRemarks, source.notes),
    processedOrderSpaRemarks(source.lineSpRemarks, source.spaRemarks),
    personName(source.createdBy),
    source.spaName,
    reportDateTime(source.spaApprovedAt ?? source.processedAt),
    reportDate(source.deliveryDueDate),
    totalCbmText(source.cbm, source.approvedQty),
    ...reportOrgCells(source.org),
  ];
  if (cells.length !== WORKBOOK_PROCESSED_ORDERS_HEADERS.length) {
    throw new Error("Processed Orders row does not match the workbook headers");
  }
  return cells;
}

export const processedOrdersReportService = {
  /**
   * One row per approved order line and SAP document for the Stimulsoft dataset.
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
          orderBy: { id: "asc" },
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

    const [spaByOrder, deliveries] = await Promise.all([
      loadSpaApprovals(orders),
      loadOrderDeliveries(tenantId, orders.map((order) => order.id)),
    ]);
    const rows: ProcessedOrdersReportRow[] = [];

    for (const order of orders) {
      const spa = spaByOrder.get(order.id);
      const delivery = deliveries.get(order.id);
      const status = processedOrderStatus(order.status, delivery?.status);
      const areaName = order.branch.area?.name ?? order.branch.branchArea?.name ?? "";

      const partsByDetail = processedOrderLineParts(order, order.details);
      for (const detail of order.details) {
        for (const part of partsByDetail.get(detail.id) ?? []) {
        const approvedQty = part.approvedQty;
        const cbmPerUnit = detail.model.cbm ? Number(detail.model.cbm) : 0;
        const cbmText = totalCbmText(detail.model.cbm, approvedQty);

        rows.push({
          dateProcessed: reportDate(order.processedAt),
          dealerName: order.branch.dealer?.name ?? "",
          branch: order.branch.name,
          brand: order.brand?.name ?? detail.model.brand?.name ?? "",
          soNumber: order.orderNumber,
          sapDocument: part.sapDocument,
          ...deliveryDrForSku(delivery, detail.model.skuCode),
          status,
          skuCode: detail.model.skuCode,
          orderedQty: part.orderedQty,
          approvedQty,
          poNumber: detail.poNumber ?? "",
          orderRemarks: processedOrderRemarks(detail.remarks, order.notes),
          spaRemarks: processedOrderSpaRemarks(detail.spRemarks, order.spaRemarks),
          // BranchOrder has no updatedBy. Last updated user is the person who created the order.
          lastUpdatedBy: personName(order.createdBy),
          spaApprovedBy: spa?.name ?? "",
          spaApprovedAt: reportDateTime(spa?.approvedAt ?? order.processedAt),
          deliveryDueDate: reportDate(order.deliveryDueDate),
          totalCbm: cbmPerUnit > 0 ? Number((cbmPerUnit * approvedQty).toFixed(4)) : null,
          totalCbmText: cbmText,
          area: areaName,
        });
        }
      }
    }

    return rows;
  },

  /** Workbook CSV rows. One row per detail and SAP document on an approved order. Not the Stimulsoft dataset. */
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
          orderBy: { id: "asc" },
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

    const [spaByOrder, orgByBranch, deliveries] = await Promise.all([
      loadSpaApprovals(orders),
      loadReportOrgColumns(
        tenantId,
        orders.map((order) => order.branchId),
      ),
      loadOrderDeliveries(tenantId, orders.map((order) => order.id)),
    ]);

    const rows: string[][] = [];
    for (const order of orders) {
      const spa = spaByOrder.get(order.id);
      const org = paymentColumns(
        orgByBranch.get(order.branchId) ?? emptyReportOrgColumns(),
        order.modeOfPayment?.name,
      );
      const delivery = deliveries.get(order.id);
      const status = processedOrderStatus(order.status, delivery?.status);

      const partsByDetail = processedOrderLineParts(order, order.details);
      for (const detail of order.details) {
        for (const part of partsByDetail.get(detail.id) ?? []) {
        rows.push(
          processedOrdersWorkbookCells({
            processedAt: order.processedAt,
            branchName: order.branch.name,
            brandName: order.brand?.name ?? detail.model.brand?.name ?? "",
            orderNumber: order.orderNumber,
            sapDocument: part.sapDocument,
            sapDocType: order.sapDocType,
            sapDocNum: order.sapDocNum,
            sapDocNums: order.sapDocNums,
            sapDocRef: order.sapDocRef,
            ...deliveryDrForSku(delivery, detail.model.skuCode),
            status,
            skuCode: detail.model.skuCode,
            quantity: part.orderedQty,
            approvedQty: part.approvedQty,
            poNumber: detail.poNumber,
            notes: order.notes,
            lineRemarks: detail.remarks,
            lineSpRemarks: detail.spRemarks,
            spaRemarks: order.spaRemarks,
            // BranchOrder has no updatedBy. Last updated user is the person who created the order.
            createdBy: order.createdBy,
            spaName: spa?.name ?? "",
            spaApprovedAt: spa?.approvedAt ?? null,
            deliveryDueDate: order.deliveryDueDate,
            cbm: detail.model.cbm,
            org,
          }),
        );
        }
      }
    }

    return rows;
  },

  async generateCsv(tenantId: string, filters: ProcessedOrdersReportFilters = {}) {
    const rows = await this.listWorkbookRows(tenantId, filters);
    return buildCsvContent([...WORKBOOK_PROCESSED_ORDERS_HEADERS], rows);
  },
};
