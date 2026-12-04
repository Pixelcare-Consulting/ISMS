import { WORKBOOK_DII_HEADERS, WORKBOOK_DII_SUMMARY_LABELS } from "@/features/reports/constants/report-headers";
import { loadReportPriceRowsByModel } from "@/features/reports/lib/load-report-price-rows";
import {
  emptyReportOrgColumns,
  loadReportOrgColumns,
  reportOrgCells,
} from "@/features/reports/lib/report-org-columns";
import { activeReportPriceAmount } from "@/features/reports/lib/report-price-list";
import {
  actualDii,
  branchesAtOrUnderTarget,
  DII_END_INVENTORY_STATUS_CODES,
  DII_SALES_STATUS_CODES,
  diiVariance,
  formatCountAndPercent,
  formatDecimal,
  roundReportNumber,
  singleSharedTarget,
} from "@/features/reports/lib/workbook-report-math";
import { prisma } from "@/lib/database/client";
import { decimalToNumber, decimalToNumberOrNull } from "@/lib/database/decimal";
import { buildCsvContent, buildCsvRow } from "@/lib/shared/csv";

export type DiiReportFilters = {
  /** Omitted = every branch. Empty = none. */
  branchIds?: string[];
  brandId?: string;
  range: { from: Date; to: Date };
  days: number;
  generatedAt: Date;
};

function emptySummaryCsv(): string {
  const summary = WORKBOOK_DII_SUMMARY_LABELS.map((label) => buildCsvRow([label, ""]));
  return [...summary, "", buildCsvContent([...WORKBOOK_DII_HEADERS], [])].join("\r\n");
}

export const diiReportService = {
  async listBrands(tenantId: string): Promise<{ id: string; name: string }[]> {
    return prisma.brand.findMany({
      where: { tenantId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  },

  /**
   * One row per branch. A chosen brand limits stock, sales, and the target to that brand.
   * Ending inventory is current branch stock (not warehouse), priced on the generation date.
   * Sales are sale-line model prices inside the range. System status stays blank: the row is a branch total.
   */
  async generateCsv(
    tenantId: string,
    filters: DiiReportFilters,
  ): Promise<{ error: string } | { csv: string }> {
    if (filters.branchIds && filters.branchIds.length === 0) {
      return { csv: emptySummaryCsv() };
    }

    const brandId = filters.brandId?.trim() || undefined;
    const branchScope = filters.branchIds ? { id: { in: filters.branchIds } } : {};
    const branchIdScope = filters.branchIds ? { branchId: { in: filters.branchIds } } : {};
    const dateFilter = { gte: filters.range.from, lte: filters.range.to };

    const [branches, brand, inventory, sales, quotas] = await Promise.all([
      prisma.branch.findMany({
        where: { tenantId, deletedAt: null, ...branchScope },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      brandId
        ? prisma.brand.findFirst({
            where: { tenantId, id: brandId },
            select: { id: true, name: true },
          })
        : Promise.resolve(null),
      prisma.branchInventory.findMany({
        where: {
          tenantId,
          ...branchIdScope,
          branch: { deletedAt: null },
          statusCode: { code: { in: [...DII_END_INVENTORY_STATUS_CODES] } },
          ...(brandId ? { serialNumber: { model: { brandId } } } : {}),
        },
        select: {
          branchId: true,
          serialNumber: { select: { modelId: true } },
        },
      }),
      prisma.branchSalesTransactionDetail.findMany({
        where: {
          statusCode: { code: { in: [...DII_SALES_STATUS_CODES] } },
          ...(brandId
            ? {
                OR: [{ brandId }, { AND: [{ brandId: null }, { model: { brandId } }] }],
              }
            : {}),
          sale: {
            tenantId,
            ...branchIdScope,
            branch: { deletedAt: null },
            OR: [
              { transactionDate: dateFilter },
              { AND: [{ transactionDate: null }, { createdAt: dateFilter }] },
            ],
          },
        },
        select: {
          modelPrice: true,
          sale: { select: { branchId: true } },
        },
      }),
      prisma.branchQuota.findMany({
        where: {
          tenantId,
          ...branchIdScope,
          branch: { deletedAt: null },
          ...(brandId ? { brandId } : {}),
          quotaDate: dateFilter,
        },
        select: { branchId: true, targetDii: true },
      }),
    ]);

    if (brandId && !brand) return { error: "Brand was not found." };

    const qtyByBranchModel = new Map<string, Map<string, number>>();
    for (const row of inventory) {
      const models = qtyByBranchModel.get(row.branchId) ?? new Map<string, number>();
      const modelId = row.serialNumber.modelId;
      models.set(modelId, (models.get(modelId) ?? 0) + 1);
      qtyByBranchModel.set(row.branchId, models);
    }

    const modelIds: string[] = [];
    for (const models of qtyByBranchModel.values()) modelIds.push(...models.keys());
    const priceRows = await loadReportPriceRowsByModel(tenantId, modelIds);
    const priceByModel = new Map<string, number>();
    for (const [modelId, rows] of priceRows) {
      const amount = activeReportPriceAmount(rows, filters.generatedAt);
      if (amount != null) priceByModel.set(modelId, amount);
    }

    const inventoryByBranch = new Map<string, number>();
    for (const [branchIdKey, models] of qtyByBranchModel) {
      let value = 0;
      for (const [modelId, qty] of models) {
        value += (priceByModel.get(modelId) ?? 0) * qty;
      }
      inventoryByBranch.set(branchIdKey, roundReportNumber(value, 2));
    }

    const salesByBranch = new Map<string, number>();
    for (const line of sales) {
      const amount = line.modelPrice == null ? 0 : decimalToNumber(line.modelPrice);
      const current = salesByBranch.get(line.sale.branchId) ?? 0;
      salesByBranch.set(line.sale.branchId, current + amount);
    }
    for (const [branchIdKey, amount] of salesByBranch) {
      salesByBranch.set(branchIdKey, roundReportNumber(amount, 2));
    }

    const targetsByBranch = new Map<string, number[]>();
    for (const quota of quotas) {
      const target = decimalToNumberOrNull(quota.targetDii);
      if (target == null) continue;
      const list = targetsByBranch.get(quota.branchId) ?? [];
      list.push(target);
      targetsByBranch.set(quota.branchId, list);
    }

    const org = await loadReportOrgColumns(
      tenantId,
      branches.map((branch) => branch.id),
    );
    const brandName = brand?.name ?? "";

    const measured: { actual: number | null; target: number | null }[] = [];
    const rows = branches.map((branch) => {
      const inventoryValue = inventoryByBranch.get(branch.id) ?? 0;
      const salesValue = salesByBranch.get(branch.id) ?? 0;
      const actualRaw = actualDii(inventoryValue, salesValue, filters.days);
      const actual = actualRaw == null ? null : roundReportNumber(actualRaw, 2);
      const target = singleSharedTarget(targetsByBranch.get(branch.id) ?? []);
      const variance = diiVariance(actual, target);
      measured.push({ actual, target });
      const columns = org.get(branch.id);
      return [
        columns?.dealerName ?? "",
        branch.name,
        formatDecimal(inventoryValue, 2),
        formatDecimal(salesValue, 2),
        formatDecimal(actual, 2),
        formatDecimal(target, 1),
        formatDecimal(variance, 4),
        brandName,
        "",
        ...reportOrgCells(columns ?? emptyReportOrgColumns(), "dii"),
      ];
    });

    const totalInventory = roundReportNumber(
      [...inventoryByBranch.values()].reduce((sum, value) => sum + value, 0),
      2,
    );
    const totalSales = roundReportNumber(
      [...salesByBranch.values()].reduce((sum, value) => sum + value, 0),
      2,
    );
    const overallRaw = branches.length === 0 ? null : actualDii(totalInventory, totalSales, filters.days);
    const overall = overallRaw == null ? null : roundReportNumber(overallRaw, 2);
    const summaryTarget = singleSharedTarget(
      measured.map((row) => row.target),
      true,
    );
    const under = branchesAtOrUnderTarget(measured);
    const summaryValues = [
      formatDecimal(overall, 2),
      formatDecimal(summaryTarget, 1),
      formatDecimal(diiVariance(overall, summaryTarget), 4),
      formatCountAndPercent(under.count, under.withTarget),
    ];
    const summary = WORKBOOK_DII_SUMMARY_LABELS.map((label, index) =>
      buildCsvRow([label, summaryValues[index] ?? ""]),
    );

    return {
      csv: [...summary, "", buildCsvContent([...WORKBOOK_DII_HEADERS], rows)].join("\r\n"),
    };
  },
};
