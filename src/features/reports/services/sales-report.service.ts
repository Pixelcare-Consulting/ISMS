import { returnRequestAppliesToLine } from "@/features/sales/constants/return-history-status";
import { WORKBOOK_SALES_HEADERS } from "@/features/reports/constants/report-headers";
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
  serialNo: string;
  skuCode: string;
  model: string;
  /** "SKU · Name", the approved CSV's MODEL column. */
  modelLabel: string;
  packageType: string;
  saleAmount: number;
  atrStatus: string;
  returnStatus: string;
  customer: string;
  siTrans: string;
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
  /** One row per sale line for the Stimulsoft `sales_lines` dataset. Column names stay the short preview list. */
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
            returnRequests: {
              orderBy: { createdAt: "desc" },
              select: { status: true, saleDetailId: true },
            },
          },
        },
      },
      orderBy: [{ sale: { createdAt: "desc" } }, { createdAt: "asc" }],
    });

    return details.map((d) => ({
      date: formatDate(d.sale.transactionDate ?? d.sale.createdAt),
      transactionNo: d.sale.transactionNo,
      branch: d.sale.branch.name,
      stockSourceBranch: d.sale.stockSourceBranch?.name ?? d.sale.branch.name,
      serialNo: d.serialNumber?.serialNo ?? "",
      skuCode: d.model?.skuCode ?? "",
      model: d.model?.name ?? "",
      modelLabel: d.model ? `${d.model.skuCode} · ${d.model.name}` : "",
      packageType: d.packageType?.name ?? "",
      saleAmount: Number(d.saleAmount ?? d.amount ?? 0),
      atrStatus: d.sale.atrStatus,
      // This line's latest request; a sibling line's return is not this line's.
      returnStatus:
        d.sale.returnRequests.find((request) =>
          returnRequestAppliesToLine(request.saleDetailId, d.id),
        )?.status ?? "",
      customer: d.sale.customerName ?? "",
      siTrans: d.sale.siTrans ?? "",
    }));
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
            branch: { select: { name: true, sapCode: true } },
            createdBy: { select: { name: true, email: true } },
            packageType: { select: { name: true } },
            paymentType: { select: { name: true } },
            saleType: { select: { name: true } },
            promoType: { select: { name: true } },
            customerDeliveryMethod: { select: { name: true } },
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
      const storedListPrice = decimalToNumberOrNull(detail.modelPrice);
      const listPrice =
        storedListPrice ??
        (detail.modelId
          ? activeReportPriceAmount(pricesByModel.get(detail.modelId) ?? [], saleDate)
          : null);
      const entered =
        decimalToNumberOrNull(detail.saleAmount) ?? decimalToNumberOrNull(detail.amount);

      return [
        org.dealerName,
        sale.branch.name,
        sale.branch.sapCode,
        detail.brand?.name ?? detail.model?.brand?.name ?? "",
        formatDate(saleDate),
        sale.customerName ?? "",
        personName(sale.createdBy),
        detail.model?.name || detail.model?.skuCode || "",
        detail.serialNumber?.serialNo ?? "",
        sale.siTrans ?? "",
        sale.infoSlipVsoRrReleased ?? "",
        sale.rrReceiveDeliver ?? "",
        moneyText(entered),
        moneyText(listPrice),
        sale.paymentType?.name ?? "",
        detail.packageType?.name ?? sale.packageType?.name ?? "",
        sale.saleType?.name ?? "",
        detail.promoType?.name ?? sale.promoType?.name ?? "",
        delivery?.deliveryNo ?? "",
        detail.statusCode?.name ?? detail.statusCode?.code ?? "",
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
