import { displayModelName } from "@/features/orders/lib/worksheet-model-display";
import { WORKBOOK_SALES_HEADERS } from "@/features/reports/constants/report-headers";
import {
  salesReportSerialText,
  salesReportStatusText,
} from "@/features/reports/lib/sales-report-status";
import { requestCoversLine } from "@/features/sales/constants/return-history-status";
import {
  emptyReportOrgColumns,
  loadReportOrgColumns,
  reportOrgCells,
} from "@/features/reports/lib/report-org-columns";
import { findLatestDeliveryReceiptsForSerials } from "@/features/reports/lib/report-delivery-receipts";
import {
  activeReportPriceAmount,
  type ReportPriceListRow,
} from "@/features/reports/lib/report-price-list";
import { prisma } from "@/lib/database/client";
import { decimalToNumberOrNull } from "@/lib/database/decimal";
import { buildCsvContent } from "@/lib/shared/csv";

export interface SalesReportFilters {
  from?: Date;
  to?: Date;
  branchIds?: string[];
}

function formatDate(value: Date | null | undefined): string {
  if (!value) return "";
  return value.toISOString().slice(0, 10);
}

function personName(user: { name: string | null; email: string } | null | undefined): string {
  if (!user) return "";
  const name = user.name?.trim() ?? "";
  return name.length > 0 ? name : user.email;
}

function moneyText(value: { toString(): string } | number | null | undefined): string {
  const amount = decimalToNumberOrNull(value);
  if (amount == null) return "";
  return amount.toFixed(2);
}

function saleDateFilter(filters: SalesReportFilters) {
  if (!filters.from && !filters.to) return undefined;
  return {
    ...(filters.from ? { gte: filters.from } : {}),
    ...(filters.to ? { lte: filters.to } : {}),
  };
}

export interface SalesReportRow {
  date: string;
  transactionNo: string;
  branch: string;
  stockSourceBranch: string;
  /** Stored serial. Empty when the line is still to-follow. Dashboards count this. */
  serialNo: string;
  /** Serial shown on the report. A missing serial is TO-FOLLOW. */
  serialLabel: string;
  skuCode: string;
  /** Model name, without the SKU. */
  model: string;
  /** "SKU · Name". Kept so older templates and dashboards still have the combined label. */
  modelLabel: string;
  packageType: string;
  /** Entered sale amount. Dashboards still sum this. */
  saleAmount: number;
  /** Model price the Sales & Returns sheet prints in Sale Amount. */
  modelPrice: number | null;
  atrStatus: string;
  returnStatus: string;
  /** Line status, including TO-FOLLOW when that is what a blank status means. */
  lineStatus: string;
  customer: string;
  siTrans: string;
  psName: string;
  saleType: string;
  paymentType: string;
  dateCreated: string;
}

interface SaleStatusSource {
  id: string;
  serialNumberId: string | null;
  statusCode: { code: string; name: string } | null;
  serialNo: string | null | undefined;
  atrStatus: string;
  returnRequests: readonly {
    status: string;
    saleDetailId: string | null;
    returnedSerialNumberId?: string | null;
  }[];
  replacements: readonly { originalSerialNumberId: string | null; transactedAt: Date | null }[];
}

function lineStatusText(source: SaleStatusSource): string {
  return salesReportStatusText({
    statusCode: source.statusCode?.code,
    statusName: source.statusCode?.name,
    serialNo: source.serialNo,
    atrStatus: source.atrStatus,
    hasCompletedReturn: source.returnRequests.some(
      (request) =>
        request.status === "completed" && requestCoversLine(request, source),
    ),
    replacementTransacted: source.replacements.some((replacement) => {
      if (replacement.transactedAt == null) return false;
      if (source.serialNumberId) return replacement.originalSerialNumberId === source.serialNumberId;
      return replacement.originalSerialNumberId == null;
    }),
  });
}

function resolvedModelPrice(
  stored: { toString(): string } | number | null | undefined,
  modelId: string | null,
  pricesByModel: ReadonlyMap<string, ReportPriceListRow[]>,
  saleDate: Date,
): number | null {
  const storedListPrice = decimalToNumberOrNull(stored);
  if (storedListPrice != null) return storedListPrice;
  if (!modelId) return null;
  return activeReportPriceAmount(pricesByModel.get(modelId) ?? [], saleDate);
}

const PRICE_LOOKUP_CHUNK = 500;

async function loadPriceRowsByModel(tenantId: string, modelIds: readonly string[]) {
  const byModel = new Map<string, ReportPriceListRow[]>();
  const ids = [...new Set(modelIds.filter((id) => id.length > 0))];
  for (let offset = 0; offset < ids.length; offset += PRICE_LOOKUP_CHUNK) {
    const chunk = ids.slice(offset, offset + PRICE_LOOKUP_CHUNK);
    const rows = await prisma.priceList.findMany({
      where: { tenantId, modelId: { in: chunk } },
      select: {
        modelId: true,
        amount: true,
        periodStart: true,
        periodEnd: true,
        packageTypeId: true,
      },
    });
    for (const row of rows) {
      const list = byModel.get(row.modelId) ?? [];
      list.push(row);
      byModel.set(row.modelId, list);
    }
  }
  return byModel;
}

export const salesReportService = {
  /** One row per sale line for the Stimulsoft `sales_lines` dataset. */
  async listRows(tenantId: string, filters: SalesReportFilters = {}): Promise<SalesReportRow[]> {
    const dateFilter = saleDateFilter(filters);

    const details = await prisma.branchSalesTransactionDetail.findMany({
      where: {
        sale: {
          tenantId,
          ...(filters.branchIds ? { branchId: { in: filters.branchIds } } : {}),
          ...(dateFilter
            ? {
                OR: [
                  { transactionDate: dateFilter },
                  {
                    AND: [
                      { transactionDate: null },
                      { createdAt: dateFilter },
                    ],
                  },
                ],
              }
            : {}),
        },
      },
      include: {
        serialNumber: { select: { serialNo: true } },
        model: { select: { skuCode: true, name: true } },
        packageType: { select: { name: true } },
        statusCode: { select: { code: true, name: true } },
        sale: {
          select: {
            transactionNo: true,
            transactionDate: true,
            createdAt: true,
            atrStatus: true,
            customerName: true,
            siTrans: true,
            branch: { select: { name: true } },
            stockSourceBranch: { select: { name: true } },
            createdBy: { select: { name: true, email: true } },
            paymentType: { select: { name: true } },
            saleType: { select: { name: true } },
            returnRequests: {
              orderBy: { createdAt: "desc" },
              select: { status: true, saleDetailId: true, returnedSerialNumberId: true },
            },
            replacements: { select: { originalSerialNumberId: true, transactedAt: true } },
          },
        },
      },
      orderBy: [{ sale: { createdAt: "desc" } }, { createdAt: "asc" }],
    });

    const modelIds = details.flatMap((detail) => (detail.modelId ? [detail.modelId] : []));
    const pricesByModel = await loadPriceRowsByModel(tenantId, modelIds);

    return details.map((d) => {
      const serialNo = d.serialNumber?.serialNo ?? "";
      const saleDate = d.sale.transactionDate ?? d.sale.createdAt;
      return {
        date: formatDate(saleDate),
        transactionNo: d.sale.transactionNo,
        branch: d.sale.branch.name,
        stockSourceBranch: d.sale.stockSourceBranch?.name ?? d.sale.branch.name,
        serialNo,
        serialLabel: salesReportSerialText(serialNo),
        skuCode: d.model?.skuCode ?? "",
        model: d.model ? displayModelName(d.model.skuCode, d.model.name) : "",
        modelLabel: d.model ? `${d.model.skuCode} · ${d.model.name}` : "",
        packageType: d.packageType?.name ?? "",
        saleAmount: Number(d.saleAmount ?? d.amount ?? 0),
        modelPrice: resolvedModelPrice(d.modelPrice, d.modelId, pricesByModel, saleDate),
        atrStatus: d.sale.atrStatus,
        // This line's latest request; a sibling line's return is not this line's.
        returnStatus:
          d.sale.returnRequests.find((request) => requestCoversLine(request, d))?.status ?? "",
        lineStatus: lineStatusText({
          id: d.id,
          serialNumberId: d.serialNumberId,
          statusCode: d.statusCode,
          serialNo,
          atrStatus: d.sale.atrStatus,
          returnRequests: d.sale.returnRequests,
          replacements: d.sale.replacements,
        }),
        customer: d.sale.customerName ?? "",
        siTrans: d.sale.siTrans ?? "",
        psName: personName(d.sale.createdBy),
        saleType: d.sale.saleType?.name ?? "",
        paymentType: d.sale.paymentType?.name ?? "",
        dateCreated: formatDate(d.sale.createdAt),
      };
    });
  },

  /**
   * Workbook CSV rows, one per sale line. Not the Stimulsoft dataset.
   * MODEL PRICE uses the line's stored modelPrice when it was saved, otherwise the active price list.
   */
  async listWorkbookRows(tenantId: string, filters: SalesReportFilters = {}): Promise<string[][]> {
    const dateFilter = saleDateFilter(filters);
    const details = await prisma.branchSalesTransactionDetail.findMany({
      where: {
        sale: {
          tenantId,
          ...(filters.branchIds ? { branchId: { in: filters.branchIds } } : {}),
          ...(dateFilter
            ? {
                OR: [
                  { transactionDate: dateFilter },
                  {
                    AND: [{ transactionDate: null }, { createdAt: dateFilter }],
                  },
                ],
              }
            : {}),
        },
      },
      include: {
        serialNumber: { select: { serialNo: true } },
        model: { select: { name: true, skuCode: true, brand: { select: { name: true } } } },
        brand: { select: { name: true } },
        packageType: { select: { name: true } },
        promoType: { select: { name: true } },
        statusCode: { select: { code: true, name: true } },
        sale: {
          select: {
            branchId: true,
            transactionDate: true,
            createdAt: true,
            updatedAt: true,
            customerName: true,
            siTrans: true,
            infoSlipVsoRrReleased: true,
            rrReceiveDeliver: true,
            proof: true,
            atrStatus: true,
            branch: { select: { name: true, sapCode: true } },
            createdBy: { select: { name: true, email: true } },
            packageType: { select: { name: true } },
            paymentType: { select: { name: true } },
            saleType: { select: { name: true } },
            promoType: { select: { name: true } },
            customerDeliveryMethod: { select: { name: true } },
            returnRequests: { select: { status: true, saleDetailId: true, returnedSerialNumberId: true } },
            replacements: { select: { originalSerialNumberId: true, transactedAt: true } },
          },
        },
      },
      orderBy: [{ sale: { createdAt: "desc" } }, { createdAt: "asc" }],
    });

    if (details.length === 0) return [];

    const serialIds = details.flatMap((detail) =>
      detail.serialNumberId ? [detail.serialNumberId] : [],
    );
    const modelIds = details.flatMap((detail) => (detail.modelId ? [detail.modelId] : []));
    const [orgByBranch, deliveryBySerial, pricesByModel] = await Promise.all([
      loadReportOrgColumns(
        tenantId,
        details.map((detail) => detail.sale.branchId),
      ),
      findLatestDeliveryReceiptsForSerials(tenantId, serialIds),
      loadPriceRowsByModel(tenantId, modelIds),
    ]);

    return details.map((detail) => {
      const sale = detail.sale;
      const saleDate = sale.transactionDate ?? sale.createdAt;
      const org = orgByBranch.get(sale.branchId) ?? emptyReportOrgColumns();
      const delivery = detail.serialNumberId
        ? deliveryBySerial.get(detail.serialNumberId)
        : undefined;
      const listPrice = resolvedModelPrice(
        detail.modelPrice,
        detail.modelId,
        pricesByModel,
        saleDate,
      );
      const serialNo = detail.serialNumber?.serialNo ?? "";

      return [
        org.dealerName,
        sale.branch.name,
        sale.branch.sapCode,
        detail.brand?.name ?? detail.model?.brand?.name ?? "",
        formatDate(saleDate),
        sale.customerName ?? "",
        personName(sale.createdBy),
        detail.model?.skuCode?.trim() ?? "",
        displayModelName(detail.model?.skuCode ?? "", detail.model?.name ?? ""),
        salesReportSerialText(serialNo),
        sale.siTrans ?? "",
        sale.infoSlipVsoRrReleased ?? "",
        sale.rrReceiveDeliver ?? "",
        moneyText(listPrice),
        moneyText(listPrice),
        sale.paymentType?.name ?? "",
        detail.packageType?.name ?? sale.packageType?.name ?? "",
        sale.saleType?.name ?? "",
        detail.promoType?.name ?? sale.promoType?.name ?? "",
        delivery?.deliveryNo ?? "",
        lineStatusText({
          id: detail.id,
          serialNumberId: detail.serialNumberId,
          statusCode: detail.statusCode,
          serialNo,
          atrStatus: sale.atrStatus,
          returnRequests: sale.returnRequests,
          replacements: sale.replacements,
        }),
        formatDate(sale.createdAt),
        // BranchSalesTransaction has no updatedBy. Last updated user is the person who created the sale.
        personName(sale.createdBy),
        formatDate(sale.updatedAt),
        sale.proof.join("; "),
        formatDate(delivery?.deliveryDate),
        sale.customerDeliveryMethod?.name ?? "",
        ...reportOrgCells(org),
      ];
    });
  },

  async generateCsv(tenantId: string, filters: SalesReportFilters = {}) {
    const rows = await this.listWorkbookRows(tenantId, filters);
    return buildCsvContent([...WORKBOOK_SALES_HEADERS], rows);
  },
};
