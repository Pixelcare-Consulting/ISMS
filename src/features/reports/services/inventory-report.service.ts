import { wholeDaysBetween } from "@/features/inventory/utils/sku-series";
import {
  pcountDisplayRemark,
  pcountResultStatus,
} from "@/features/monthly-sir/constants/pcount-upload";
import {
  PCOUNT_UPLOAD_SCHEDULED,
  PCOUNT_UPLOAD_SLOTS,
} from "@/features/monthly-sir/lib/pcount-upload-allowance";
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
  /** Count sheet wording, for the preview's REMARKS column. */
  remark: string;
  /** Counted status code. Blank when missing or not resolved yet. */
  result: string;
  /** Counted time, else the session close, else the session create. */
  date: Date;
  /** Who counted the unit, else who uploaded the count, else who created the session. */
  countedBy: string;
};

/**
 * Latest promodiser count and latest Team Leader count for one serial at one branch.
 * Each fills its own report columns, so a later promodiser count no longer hides
 * the TL result.
 */
type SerialCounts = {
  promodiser?: ClosedCountSnapshot;
  teamLead?: ClosedCountSnapshot;
};

type CounterRoles = {
  userRoles?: {
    role: {
      slug: string;
      deletedAt: Date | null;
      rolePermissions?: { permission: { slug: string } }[];
    };
  }[];
};

type CountPerson = { name: string | null; email: string } | null | undefined;

function personName(...people: CountPerson[]): string {
  for (const person of people) {
    const label = person?.name?.trim() || person?.email;
    if (label) return label;
  }
  return "";
}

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

/**
 * Fallback for counts that were not saved through an Upload P-COUNT button
 * (older uploads, manual input inside the P-Count). A counter is a Team Leader
 * when a role slug is `tl`, or when their roles grant "Upload with free slots"
 * and not "Upload on scheduled days".
 */
export function isTeamLeadCounter(user: CounterRoles | null | undefined): boolean {
  const roles = (user?.userRoles ?? []).filter((membership) => membership.role.deletedAt == null);
  if (roles.some((membership) => membership.role.slug.trim().toLowerCase() === "tl")) {
    return true;
  }
  const slugs = new Set(
    roles.flatMap((membership) =>
      (membership.role.rolePermissions ?? []).map((grant) => grant.permission.slug),
    ),
  );
  return slugs.has(PCOUNT_UPLOAD_SLOTS) && !slugs.has(PCOUNT_UPLOAD_SCHEDULED);
}

/** Upload button wins. Without one, the counter's roles decide. */
export function countIsTeamLead(
  uploadKind: "scheduled" | "non_scheduled" | null | undefined,
  countedBy: CounterRoles | null | undefined,
): boolean {
  if (uploadKind === "non_scheduled") return true;
  if (uploadKind === "scheduled") return false;
  return isTeamLeadCounter(countedBy);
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
  const latest = new Map<string, SerialCounts>();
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
        countedStatusCode: true,
        systemStatusCodeId: true,
        session: {
          select: {
            branchId: true,
            createdAt: true,
            closedAt: true,
            uploadKind: true,
            createdBy: { select: { name: true, email: true } },
            monthlySirRequest: {
              select: { uploadedBy: { select: { name: true, email: true } } },
            },
          },
        },
        variance: { select: { varianceType: true, description: true } },
        countedBy: {
          select: {
            name: true,
            email: true,
            userRoles: {
              select: {
                role: {
                  select: {
                    slug: true,
                    deletedAt: true,
                    rolePermissions: {
                      where: {
                        permission: {
                          slug: { in: [PCOUNT_UPLOAD_SCHEDULED, PCOUNT_UPLOAD_SLOTS] },
                        },
                      },
                      select: { permission: { select: { slug: true } } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    const systemStatuses = await prisma.reasonStatusCode.findMany({
      where: { id: { in: [...new Set(lines.map((line) => line.systemStatusCodeId))] } },
      select: { id: true, code: true },
    });
    const systemStatusById = new Map(systemStatuses.map((row) => [row.id, row.code]));
    for (const line of lines) {
      const key = `${line.session.branchId}\0${line.serialNumberId}`;
      const closedAt = line.session.closedAt ?? line.session.createdAt;
      const at = closedAt.getTime();
      const slot = countIsTeamLead(line.session.uploadKind, line.countedBy)
        ? "teamLead"
        : "promodiser";
      const counts = latest.get(key) ?? {};
      const current = counts[slot];
      if (current && current.at > at) continue;
      counts[slot] = {
        at,
        remark: pcountDisplayRemark({
          expectedInCount: line.expectedInCount,
          lineStatus: line.status,
          varianceType: line.variance?.varianceType ?? null,
          notes: line.notes,
          countedStatusCode: line.countedStatusCode,
        }),
        result: pcountResultStatus({
          expectedInCount: line.expectedInCount,
          lineStatus: line.status,
          varianceType: line.variance?.varianceType ?? null,
          countedStatusCode: line.countedStatusCode,
          notes: line.notes,
          varianceDescription: line.variance?.description ?? null,
          systemStatus: systemStatusById.get(line.systemStatusCodeId),
        }),
        date: line.countedAt ?? closedAt,
        countedBy: personName(
          line.countedBy,
          line.session.monthlySirRequest?.uploadedBy,
          line.session.createdBy,
        ),
      };
      latest.set(key, counts);
    }
  }

  return latest;
}

type InventoryItem = Awaited<ReturnType<typeof loadBranchInventory>>[number];

type PreparedLine = {
  item: InventoryItem;
  delivery: LatestDeliveryReceipt | undefined;
  counts: SerialCounts | undefined;
};

/** The newer of the promodiser and TL counts, for the one-column preview. */
function latestOfCounts(counts: SerialCounts | undefined): ClosedCountSnapshot | undefined {
  const { promodiser, teamLead } = counts ?? {};
  if (!promodiser) return teamLead;
  if (!teamLead) return promodiser;
  return teamLead.at > promodiser.at ? teamLead : promodiser;
}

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
      counts: counts.get(`${item.branchId}\0${item.serialNumberId}`),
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
  const { item, delivery } = line;
  const count = latestOfCounts(line.counts);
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

/** Download row in WORKBOOK_INVENTORY_DETAIL_HEADERS order (28 cells). */
function workbookDetailRow(
  line: PreparedLine,
  orgDealerName: string,
  orgCells: string[],
): InventoryReportCell[] {
  const { item, delivery } = line;
  const model = item.serialNumber.model;
  const promodiser = line.counts?.promodiser;
  const teamLead = line.counts?.teamLead;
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
    promodiser?.result ?? "",
    formatDate(promodiser?.date),
    promodiser?.countedBy ?? "",
    teamLead?.result ?? "",
    formatDate(teamLead?.date),
    teamLead?.countedBy ?? "",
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
 * Same branch inventory as the preview, with the workbook's 28 detail columns.
 * Branch rows only. P.COUNT/SIR holds the latest promodiser (Scheduled) count and
 * TL P.COUNT/SIR the latest Team Leader (Not Scheduled) count, each on its own.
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
   * Sectioned CSV. The detail block uses the workbook's 28 columns.
   * Kept for the sectioned CSV shape; the screen downloads Excel.
   */
  async generateCsv(tenantId: string, filters: InventoryReportFilters = {}) {
    const { summaryRows, detailRows } = await buildInventoryWorkbookRows(tenantId, filters);
    return buildInventoryReportSectionedCsv(summaryRows, detailRows);
  },

  /** Branch inventory Excel: SUMMARY sheet plus the 28-column DETAIL sheet. */
  async generateWorkbook(
    tenantId: string,
    filters: InventoryReportFilters = {},
  ): Promise<Buffer> {
    const { summaryRows, detailRows } = await buildInventoryWorkbookRows(tenantId, filters);
    return buildInventoryReportWorkbook(summaryRows, detailRows);
  },
};
