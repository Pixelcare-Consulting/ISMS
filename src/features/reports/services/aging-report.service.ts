import {
  WORKBOOK_AGEING_BUCKETS,
  WORKBOOK_AGEING_SUMMARY_LABELS,
} from "@/features/reports/constants/report-headers";
import { loadReportPriceRowsByModel } from "@/features/reports/lib/load-report-price-rows";
import { daysUntilAgeing, reportAgeingAnchor, reportAgeingDays } from "@/features/reports/lib/report-ageing";
import { findLatestDeliveryReceiptsForSerials } from "@/features/reports/lib/report-delivery-receipts";
import { reportDate as formatReportDate, reportModelName } from "@/features/reports/lib/report-display";
import {
  emptyReportOrgColumns,
  loadReportOrgColumns,
  reportOrgCells,
} from "@/features/reports/lib/report-org-columns";
import { activeReportPriceAmount } from "@/features/reports/lib/report-price-list";
import {
  CONCESSION_MODE_OF_PAYMENT_NAME,
  formatPercent,
  includeAgeingUnit,
  summarizeAgeing,
  type ReportInstantRange,
} from "@/features/reports/lib/workbook-report-math";
import { buildAgeingWorkbook, type WorkbookCell } from "@/features/reports/utils/workbook-report.workbook";
import { prisma } from "@/lib/database/client";

export type AgingReportFilters = {
  branchIds?: string[];
  range: ReportInstantRange;
  generatedAt: Date;
};

type IncludedUnit = {
  branchId: string;
  branchName: string;
  serialNo: string;
  modelId: string;
  modelName: string;
  brandName: string;
  status: string;
  drDate: string;
  drNo: string;
  ageDays: number;
  price: number | null;
};

export const agingReportService = {
  /**
   * Concession dealers only (mode of payment name CONCESS).
   * Age is the report date minus the delivery date, or inventory createdAt when there is no receipt.
   * The report date is the To date, or the generation instant when To is empty.
   * Model price is the price list on the generation date.
   */
  async generateWorkbook(tenantId: string, filters: AgingReportFilters): Promise<Buffer> {
    if (filters.branchIds && filters.branchIds.length === 0) {
      return buildAgeingWorkbook({
        summary: emptySummary(),
        buckets: emptyBuckets(),
        detailRows: [],
      });
    }

    const rows = await prisma.branchInventory.findMany({
      where: {
        tenantId,
        ...(filters.branchIds ? { branchId: { in: filters.branchIds } } : {}),
        branch: {
          deletedAt: null,
          dealer: {
            modeOfPayment: {
              name: { equals: CONCESSION_MODE_OF_PAYMENT_NAME, mode: "insensitive" },
            },
          },
        },
      },
      select: {
        branchId: true,
        createdAt: true,
        serialNumberId: true,
        statusCode: { select: { code: true } },
        branch: { select: { name: true } },
        serialNumber: {
          select: {
            serialNo: true,
            modelId: true,
            model: {
              select: {
                name: true,
                skuCode: true,
                brand: { select: { name: true } },
              },
            },
          },
        },
      },
    });

    const reportDate = filters.range.to ?? filters.generatedAt;
    const deliveries = await findLatestDeliveryReceiptsForSerials(
      tenantId,
      rows.map((row) => row.serialNumberId),
    );

    const included: IncludedUnit[] = [];
    for (const row of rows) {
      const delivery = deliveries.get(row.serialNumberId);
      const anchor = reportAgeingAnchor(delivery?.deliveryDate ?? null, row.createdAt);
      if (!includeAgeingUnit(anchor, filters.range, reportDate)) continue;
      included.push({
        branchId: row.branchId,
        branchName: row.branch.name,
        serialNo: row.serialNumber.serialNo,
        modelId: row.serialNumber.modelId,
        modelName: reportModelName(row.serialNumber.model),
        brandName: row.serialNumber.model.brand?.name ?? "",
        status: row.statusCode.code,
        drDate: formatReportDate(delivery?.deliveryDate),
        drNo: delivery?.deliveryNo ?? "",
        ageDays: reportAgeingDays(anchor, reportDate),
        price: null,
      });
    }

    included.sort((a, b) => a.branchName.localeCompare(b.branchName) || a.serialNo.localeCompare(b.serialNo));

    const [prices, org] = await Promise.all([
      loadReportPriceRowsByModel(
        tenantId,
        included.map((unit) => unit.modelId),
      ),
      loadReportOrgColumns(
        tenantId,
        included.map((unit) => unit.branchId),
      ),
    ]);

    for (const unit of included) {
      unit.price = activeReportPriceAmount(prices.get(unit.modelId) ?? [], filters.generatedAt);
    }

    const summary = summarizeAgeing(included.map((unit) => ({ ageDays: unit.ageDays, price: unit.price })));
    const detailRows: WorkbookCell[][] = included.map((unit) => {
      const columns = org.get(unit.branchId) ?? emptyReportOrgColumns();
      return [
        columns.dealerName,
        unit.branchName,
        unit.drDate,
        unit.drNo,
        unit.brandName,
        unit.modelName,
        unit.serialNo,
        unit.ageDays,
        unit.price ?? "",
        unit.status,
        daysUntilAgeing(unit.ageDays),
        ...reportOrgCells(columns),
      ];
    });

    return buildAgeingWorkbook({
      summary: [
        { label: WORKBOOK_AGEING_SUMMARY_LABELS[0], value: summary.qty },
        { label: WORKBOOK_AGEING_SUMMARY_LABELS[1], value: summary.value },
        { label: WORKBOOK_AGEING_SUMMARY_LABELS[2], value: summary.agingQty },
        { label: WORKBOOK_AGEING_SUMMARY_LABELS[3], value: summary.agingValue },
        { label: WORKBOOK_AGEING_SUMMARY_LABELS[4], value: formatPercent(summary.agingRatio) },
        { label: WORKBOOK_AGEING_SUMMARY_LABELS[5], value: summary.averageAge ?? "" },
      ],
      buckets: WORKBOOK_AGEING_BUCKETS.map((bucket, index) => {
        const stat = summary.buckets[index];
        return {
          range: bucket.range,
          count: stat?.count ?? 0,
          percent: formatPercent(stat?.ratio ?? null),
          status: bucket.status,
        };
      }),
      detailRows,
    });
  },
};

function emptySummary() {
  return WORKBOOK_AGEING_SUMMARY_LABELS.map((label, index) => ({
    label,
    value: index === 4 || index === 5 ? "" : 0,
  }));
}

function emptyBuckets() {
  return WORKBOOK_AGEING_BUCKETS.map((bucket) => ({
    range: bucket.range,
    count: 0,
    percent: "",
    status: bucket.status,
  }));
}
