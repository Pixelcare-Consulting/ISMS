import { wholeDaysBetween } from "@/features/inventory/utils/sku-series";
import { pcountDisplayRemark } from "@/features/monthly-sir/constants/pcount-upload";
import { reportAgeingAnchor, reportAgeingDays } from "@/features/reports/lib/report-ageing";
import { reportModelName } from "@/features/reports/lib/report-display";
import {
  findLatestDeliveryReceiptsForSerials,
  type LatestDeliveryReceipt,
} from "@/features/reports/lib/report-delivery-receipts";
import {
  emptyReportOrgColumns,
  loadReportOrgColumns,
  reportOrgCells,
} from "@/features/reports/lib/report-org-columns";
import { buildInventoryReportSectionedCsv } from "@/features/reports/utils/inventory-report-csv";
import { buildInventoryReportWorkbook } from "@/features/reports/utils/inventory-report.workbook";
import { prisma } from "@/lib/database/client";

export interface InventoryReportFilters {
  from?: Date;
  to?: Date;
  /** Empty / omitted = no branch restriction (tenant-wide or full AOR). */
  branchIds?: string[];
  /** Case-insensitive SKU contains. Empty / omitted = no SKU filter. */
  sku?: string;
  /**
   * Inventory status codes. Omitted → no status filter (caller should default).
   * Empty array → no status filter. Non-empty → match any listed code.
   */
  statusCodes?: string[];
}

export type InventoryReportCell = string | number | null | undefined;

export type InventoryReportRows = {
  summaryRows: InventoryReportCell[][];
  detailRows: InventoryReportCell[][];
};

const COUNT_LOOKUP_CHUNK = 500;

type ClosedCountSnapshot = {
  at: number;
  remark: string;
  /** Counted time, else the session close, else the session create. */
  date: Date;
  countedByIsTl: boolean;
};

function formatDate(value: Date | null | undefined): string {
  if (!value) return "";
  return value.toISOString().slice(0, 10);
}

function inDateRange(
  value: Date,
  from: Date | undefined,
  to: Date | undefined,
): boolean {
  if (from && value < from) return false;
  if (to && value > to) return false;
  return true;
}

function isTeamLead(
  user:
    | {
        userRoles?: { role: { slug: string; deletedAt: Date | null } }[];
      }
    | null
    | undefined,
): boolean {
  if (!user?.userRoles) return false;
  return user.userRoles.some(
    (membership) =>
      membership.role.deletedAt == null &&
      membership.role.slug.trim().toLowerCase() === "tl",
  );
}

const inventoryInclude = {
  statusCode: { select: { code: true, name: true } },
  serialNumber: {
    select: {
      serialNo: true,
      model: {
        select: {
          skuCode: true,
          name: true,
          brand: { select: { name: true } },
        },
      },
    },
  },
  branch: {
    select: {
      name: true,
      area: { select: { name: true } },
      branchArea: { select: { name: true } },
      dealer: {
        select: {
          name: true,
          dealerType: { select: { name: true } },
          modeOfPayment: { select: { name: true } },
          dealerArea: { select: { name: true } },
        },
      },
    },
  },
} as const;

function inventoryWhere(tenantId: string, filters: InventoryReportFilters) {
  const branchScope =
    filters.branchIds && filters.branchIds.length > 0
      ? { branchId: { in: filters.branchIds } }
      : {};

  const skuTrimmed = filters.sku?.trim();
  const skuScope = skuTrimmed
    ? {
        serialNumber: {
          model: {
            skuCode: { contains: skuTrimmed, mode: "insensitive" as const },
          },
        },
      }
    : {};

  const statusCodes = filters.statusCodes?.filter((code) => code.trim().length > 0);
  const statusScope =
    statusCodes && statusCodes.length > 0
      ? { statusCode: { code: { in: statusCodes } } }
      : {};

  return {
    tenantId,
    ...branchScope,
    ...skuScope,
    ...statusScope,
  };
}

async function loadBranchInventory(tenantId: string, filters: InventoryReportFilters) {
  return prisma.branchInventory.findMany({
    where: inventoryWhere(tenantId, filters),
    include: inventoryInclude,
    orderBy: [
      { branch: { name: "asc" } },
      { serialNumber: { serialNo: "asc" } },
    ],
  });
}

/**
 * Latest closed count for a serial at a branch.
 * Session order is close time, then create time. The remark uses `pcountDisplayRemark`.
 */
async function findLatestClosedCounts(tenantId: string, serialNumberIds: string[]) {
  const latest = new Map<string, ClosedCountSnapshot>();
  if (serialNumberIds.length === 0) return latest;

  for (let i = 0; i < serialNumberIds.length; i += COUNT_LOOKUP_CHUNK) {
    const chunk = serialNumberIds.slice(i, i + COUNT_LOOKUP_CHUNK);
    const lines = await prisma.stockCountLine.findMany({
      where: {
        serialNumberId: { in: chunk },
        session: {
          tenantId,
          status: { notIn: ["draft", "in_progress"] },
        },
      },
      select: {
        serialNumberId: true,
        expectedInCount: true,
        status: true,
        notes: true,
        countedAt: true,
        session: { select: { branchId: true, createdAt: true, closedAt: true } },
        variance: { select: { varianceType: true } },
        countedBy: {
          select: {
            userRoles: {
              select: { role: { select: { slug: true, deletedAt: true } } },
            },
          },
        },
      },
    });
    for (const line of lines) {
      const key = `${line.session.branchId}\0${line.serialNumberId}`;
      const closedAt = line.session.closedAt ?? line.session.createdAt;
      const at = closedAt.getTime();
      const current = latest.get(key);
      if (current && current.at > at) continue;
      latest.set(key, {
        at,
        remark: pcountDisplayRemark({
          expectedInCount: line.expectedInCount,
          lineStatus: line.status,
          varianceType: line.variance?.varianceType ?? null,
          notes: line.notes,
        }),
        date: line.countedAt ?? closedAt,
        countedByIsTl: isTeamLead(line.countedBy),
      });
    }
  }

  return latest;
}

type InventoryItem = Awaited<ReturnType<typeof loadBranchInventory>>[number];

type PreparedLine = {
  item: InventoryItem;
  delivery: LatestDeliveryReceipt | undefined;
  count: ClosedCountSnapshot | undefined;
};

async function prepareInventory(
  tenantId: string,
  filters: InventoryReportFilters,
): Promise<{ summaryRows: InventoryReportCell[][]; lines: PreparedLine[] }> {
  const rows = await loadBranchInventory(tenantId, filters);
  const serialIds = rows.map((row) => row.serialNumberId);
  const [deliveryBySerial, counts] = await Promise.all([
    findLatestDeliveryReceiptsForSerials(tenantId, serialIds),
    findLatestClosedCounts(tenantId, serialIds),
  ]);

  const lines: PreparedLine[] = [];
  const summaryCounts = new Map<string, number>();

  for (const item of rows) {
    const delivery = deliveryBySerial.get(item.serialNumberId);
    const filterDate = delivery?.deliveryDate ?? item.updatedAt;
    if (!inDateRange(filterDate, filters.from, filters.to)) continue;

    const statusLabel = item.statusCode.name ?? item.statusCode.code;
    const sku = item.serialNumber.model.skuCode;
    const summaryKey = `${item.branch.name}\u0000${sku}\u0000${statusLabel}`;
    summaryCounts.set(summaryKey, (summaryCounts.get(summaryKey) ?? 0) + 1);

    lines.push({
      item,
      delivery,
      count: counts.get(`${item.branchId}\0${item.serialNumberId}`),
    });
  }

  const summaryRows = [...summaryCounts.entries()]
    .map(([key, qty]) => {
      const [branch, sku, status] = key.split("\u0000");
      return [branch, sku, status, qty] as InventoryReportCell[];
    })
    .sort((a, b) => {
      const branchCmp = String(a[0]).localeCompare(String(b[0]));
      if (branchCmp !== 0) return branchCmp;
      const skuCmp = String(a[1]).localeCompare(String(b[1]));
      if (skuCmp !== 0) return skuCmp;
      return String(a[2]).localeCompare(String(b[2]));
    });

  return { summaryRows, lines };
}

/** Preview row. Positional match for `INVENTORY_REPORT_DETAIL_HEADERS`. */
function previewDetailRow(line: PreparedLine): InventoryReportCell[] {
  const { item, delivery, count } = line;
  const dealer = item.branch.dealer;
  const agingAnchor = delivery?.deliveryDate ?? item.createdAt;
  return [
    dealer?.name ?? "",
    item.branch.name,
    dealer?.dealerType?.name ?? "",
    dealer?.modeOfPayment?.name ?? "",
    item.branch.area?.name ?? "",
    dealer?.dealerArea?.name ?? "",
    item.branch.branchArea?.name ?? "",
    item.serialNumber.serialNo,
    item.serialNumber.model.skuCode,
    item.serialNumber.model.name,
    item.statusCode.name ?? item.statusCode.code,
    delivery?.deliveryNo ?? "",
    formatDate(delivery?.deliveryDate),
    wholeDaysBetween(agingAnchor),
    count?.remark ?? "",
  ];
}

/** Download row in WORKBOOK_INVENTORY_DETAIL_HEADERS order (26 cells). */
function workbookDetailRow(
  line: PreparedLine,
  orgDealerName: string,
  orgCells: string[],
): InventoryReportCell[] {
  const { item, delivery, count } = line;
  const model = item.serialNumber.model;
  const pcountResult = count?.remark ?? "";
  const pcountDate = count ? formatDate(count.date) : "";
  const tlResult = count?.countedByIsTl ? pcountResult : "";
  const tlDate = count?.countedByIsTl ? pcountDate : "";
  return [
    orgDealerName,
    item.branch.name,
    ...orgCells,
    formatDate(delivery?.deliveryDate),
    delivery?.deliveryNo ?? "",
    model.brand?.name ?? "",
    reportModelName(model),
    item.serialNumber.serialNo,
    item.statusCode.name ?? item.statusCode.code,
    formatDate(item.statusUpdatedAt),
    reportAgeingDays(reportAgeingAnchor(delivery?.deliveryDate ?? null, item.createdAt)),
    pcountResult,
    pcountDate,
    tlResult,
    tlDate,
  ];
}

/**
 * SUMMARY qty rows and DETAIL serial rows for the Stimulsoft inventory preview.
 * Detail cells stay in `INVENTORY_REPORT_DETAIL_HEADERS` order. The Excel file
 * uses {@link buildInventoryWorkbookRows}.
 * Date filter uses DR date when present, otherwise inventory `updatedAt`.
 */
export async function buildInventoryReportRows(
  tenantId: string,
  filters: InventoryReportFilters = {},
): Promise<InventoryReportRows> {
  const prepared = await prepareInventory(tenantId, filters);
  return {
    summaryRows: prepared.summaryRows,
    detailRows: prepared.lines.map(previewDetailRow),
  };
}

/**
 * Same branch inventory as the preview, with the workbook's 26 detail columns.
 * Branch rows only. TL count columns are filled only when `countedBy` has role `tl`.
 */
export async function buildInventoryWorkbookRows(
  tenantId: string,
  filters: InventoryReportFilters = {},
): Promise<InventoryReportRows> {
  const prepared = await prepareInventory(tenantId, filters);
  const orgByBranch = await loadReportOrgColumns(
    tenantId,
    prepared.lines.map((line) => line.item.branchId),
  );

  return {
    summaryRows: prepared.summaryRows,
    detailRows: prepared.lines.map((line) => {
      const org = orgByBranch.get(line.item.branchId) ?? emptyReportOrgColumns();
      return workbookDetailRow(line, org.dealerName, reportOrgCells(org));
    }),
  };
}

export const inventoryReportService = {
  /**
   * Sectioned CSV. The detail block uses the workbook's 26 columns.
   * Kept for the sectioned CSV shape; the screen downloads Excel.
   */
  async generateCsv(tenantId: string, filters: InventoryReportFilters = {}) {
    const { summaryRows, detailRows } = await buildInventoryWorkbookRows(tenantId, filters);
    return buildInventoryReportSectionedCsv(summaryRows, detailRows);
  },

  /** Branch inventory Excel: SUMMARY sheet plus the 26-column DETAIL sheet. */
  async generateWorkbook(
    tenantId: string,
    filters: InventoryReportFilters = {},
  ): Promise<Buffer> {
    const { summaryRows, detailRows } = await buildInventoryWorkbookRows(tenantId, filters);
    return buildInventoryReportWorkbook(summaryRows, detailRows);
  },
};
