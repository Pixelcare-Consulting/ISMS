import {
  hasDashboardFullAccess,
  resolveDashboardCapabilities,
} from "@/features/dashboard/constants/dashboard-permissions";
import {
  getDashboardAnalytics,
  getDashboardKpis,
} from "@/features/dashboard/services/dashboard-kpi.service";
import { getDashboardSalesAnalytics } from "@/features/dashboard/services/dashboard-sales.service";
import {
  narrowReportScope,
  REPORT_DEALER_BRANCH_SCOPE_ERROR,
  resolveReportBranchScope,
  type UnassignedBranchRule,
} from "@/features/reports/lib/report-branch-scope";
import {
  INVENTORY_REPORT_ACCESS,
  PULLOUT_REPORT_ACCESS,
  REPORT_ACCESS,
  SALES_REPORT_ACCESS,
  TRANSFER_REPORT_ACCESS,
} from "@/features/reports/constants/report-access";
import { dailyStockReportService } from "@/features/reports/services/daily-stock-report.service";
import { orderSummaryStatuses } from "@/features/reports/constants/order-summary";
import { orderSummaryReportService } from "@/features/reports/services/order-summary-report.service";
import { pulloutReportGroups } from "@/features/reports/constants/pullout-report";
import { pulloutReportService } from "@/features/reports/services/pullout-report.service";
import { manilaDayWindow, manilaTodayIso } from "@/features/orders/utils/manila-calendar";
import { reportDateTime } from "@/features/reports/lib/report-display";
import { buildInventoryReportRows } from "@/features/reports/services/inventory-report.service";
import { processedOrdersReportService } from "@/features/reports/services/processed-orders-report.service";
import { salesReportService } from "@/features/reports/services/sales-report.service";
import { transferReportService } from "@/features/reports/services/transfer-report.service";
import {
  agingBucketLabel,
  DATASET_CATALOG,
  type DatasetKey,
  type DatasetRow,
} from "@/features/reporting/datasets/dataset-catalog";
import type { DatasetParams } from "@/features/reporting/schemas/dataset-params.schema";
import {
  PCOUNT_REPORT_ACCESS,
  isPcountReportUnrestricted,
} from "@/features/stock-audit/constants/pcount-report-access";
import { stockAuditService } from "@/features/stock-audit/services/stock-audit.service";
import { canAccessReturns } from "@/features/returns/constants/returns-permissions";
import { canAccessSales } from "@/features/sales/constants/sales-permissions";
import type { KpiStatusCount } from "@/lib/kpi-cards/types";

/**
 * Caps each dataset response. Server action payloads stay under the 4.5 MB
 * Vercel response limit and custom dashboards cannot pull whole tables.
 */
export const MAX_DATASET_ROWS = 10_000;

export interface DatasetContext {
  tenantId: string;
  userId: string;
  permissions: string[];
}

export class DatasetAccessError extends Error {}

interface DatasetDefinition {
  canAccess: (permissions: string[]) => boolean;
  load: (ctx: DatasetContext, params: DatasetParams) => Promise<DatasetRow[]>;
}

const anyOf =
  (required: readonly string[]) =>
  (permissions: string[]): boolean =>
    required.some((p) => permissions.includes(p));

const canSeeOps = (permissions: string[]) => resolveDashboardCapabilities(permissions).hasOps;
const canSeeSalesAnalytics = (permissions: string[]) =>
  canAccessSales(permissions) || canAccessReturns(permissions);

/**
 * Same branch rule as the report exports (role/permission → AOR → the
 * dataset's no-AOR fallback), optionally narrowed to one dealer and one branch.
 */
async function scopedBranchIds(
  ctx: DatasetContext,
  params: DatasetParams,
  unassigned: UnassignedBranchRule = "NO_BRANCHES",
): Promise<string[] | undefined> {
  const narrowed = await narrowReportScope(ctx.tenantId, await resolveReportBranchScope(ctx, unassigned), {
    dealerId: params.dealerId,
    branchId: params.branchId,
  });
  if (narrowed === null) throw new DatasetAccessError(REPORT_DEALER_BRANCH_SCOPE_ERROR);
  return narrowed;
}

function startOfDay(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function endOfDay(value: string): Date {
  return new Date(`${value}T23:59:59.999Z`);
}

function dateRange(params: DatasetParams) {
  return {
    from: params.from ? startOfDay(params.from) : undefined,
    to: params.to ? endOfDay(params.to) : undefined,
  };
}

/** From/To as Manila day windows; defaults to today, and a missing end to the start's day. */
function manilaRange(params: DatasetParams) {
  return {
    from: manilaDayWindow(params.from ?? manilaTodayIso()),
    to: manilaDayWindow(params.to ?? params.from ?? manilaTodayIso()),
  };
}

/** Maps positional rows (inventory workbook shape) onto catalog column names. */
function rowsFromCells(key: DatasetKey, cells: (string | number | null | undefined)[][]): DatasetRow[] {
  const columns = DATASET_CATALOG[key].columns;
  return cells.map((cell) =>
    Object.fromEntries(columns.map((column, i) => [column.name, cell[i] ?? null])),
  );
}

/**
 * Report row interfaces are flat string/number/null records; TypeScript just
 * can't see an index signature on a named interface.
 */
function asRows<T extends { [K in keyof T]: string | number | null }>(rows: T[]): DatasetRow[] {
  return rows as unknown as DatasetRow[];
}

function statusRows(items: KpiStatusCount[]): DatasetRow[] {
  return items.map((s) => ({ code: s.code, name: s.name, count: s.count }));
}

async function loadInventoryRows(ctx: DatasetContext, params: DatasetParams) {
  return buildInventoryReportRows(ctx.tenantId, {
    ...dateRange(params),
    branchIds: await scopedBranchIds(ctx, params, "ALL_BRANCHES"),
    sku: params.sku || undefined,
    // Same default as the inventory export: omitted → STK only.
    statusCodes: params.statusCodes ?? ["STK"],
  });
}

async function loadSalesAnalytics(ctx: DatasetContext) {
  return getDashboardSalesAnalytics(ctx.tenantId, ctx.userId, hasDashboardFullAccess(ctx.permissions));
}

const DATASETS: Record<DatasetKey, DatasetDefinition> = {
  sales_lines: {
    canAccess: anyOf(SALES_REPORT_ACCESS),
    load: async (ctx, params) =>
      asRows(await salesReportService.listRows(ctx.tenantId, {
        ...dateRange(params),
        branchIds: await scopedBranchIds(ctx, params),
      })),
  },
  transfers: {
    canAccess: anyOf(TRANSFER_REPORT_ACCESS),
    load: async (ctx, params) =>
      asRows(await transferReportService.listRows(ctx.tenantId, {
        ...dateRange(params),
        branchIds: await scopedBranchIds(ctx, params),
      })),
  },
  processed_orders: {
    canAccess: anyOf(REPORT_ACCESS),
    load: async (ctx, params) => {
      const { from, to } = dateRange(params);
      return asRows(await processedOrdersReportService.listRows(ctx.tenantId, {
        processedFrom: from,
        processedTo: to,
        branchIds: await scopedBranchIds(ctx, params),
      }));
    },
  },
  order_summary: {
    canAccess: anyOf(REPORT_ACCESS),
    load: async (ctx, params) => {
      // Manila days, so "today" means the branch's today. A missing end runs to the start's day.
      const { from, to } = manilaRange(params);
      if (!from || !to) return [];
      return asRows(
        await orderSummaryReportService.listRows(ctx.tenantId, {
          from: from.start,
          to: to.end,
          statuses: orderSummaryStatuses(params.orderStatuses),
          branchIds: await scopedBranchIds(ctx, params),
        }),
      );
    },
  },
  pullouts: {
    canAccess: anyOf(PULLOUT_REPORT_ACCESS),
    load: async (ctx, params) => {
      // Manila days, as on Order summary. A missing end runs to the start's day.
      const { from, to } = manilaRange(params);
      if (!from || !to) return [];
      return asRows(
        await pulloutReportService.listRows(ctx.tenantId, {
          from: from.start,
          to: to.end,
          statusGroups: pulloutReportGroups(params.pulloutStatuses),
          branchIds: await scopedBranchIds(ctx, params),
          conditions: params.pulloutConditions,
          reasonCodeIds: params.pulloutReasonIds,
          sapStatus: params.pulloutSapStatus,
        }),
      );
    },
  },
  daily_stock: {
    canAccess: anyOf(REPORT_ACCESS),
    load: async (ctx, params) => {
      // Schema already enforces YYYY-MM-DD; the fallback is today in Manila.
      const day = manilaDayWindow(params.date ?? manilaTodayIso());
      if (!day) return [];
      return asRows(
        await dailyStockReportService.listRows(ctx.tenantId, { day, branchIds: await scopedBranchIds(ctx, params) }),
      );
    },
  },
  inventory_detail: {
    canAccess: anyOf(INVENTORY_REPORT_ACCESS),
    load: async (ctx, params) =>
      rowsFromCells("inventory_detail", (await loadInventoryRows(ctx, params)).detailRows).map((row) => ({
        ...row,
        agingBucket: typeof row.agingDays === "number" ? agingBucketLabel(row.agingDays) : null,
      })),
  },
  inventory_summary: {
    canAccess: anyOf(INVENTORY_REPORT_ACCESS),
    load: async (ctx, params) =>
      rowsFromCells("inventory_summary", (await loadInventoryRows(ctx, params)).summaryRows),
  },
  pcount_sessions: {
    canAccess: anyOf(PCOUNT_REPORT_ACCESS),
    // Same rows and branch rule as the P-Count report page.
    load: async (ctx, params) => {
      const { from, to } = dateRange(params);
      const result = await stockAuditService.listClosedForReport(
        ctx.tenantId,
        ctx.userId,
        isPcountReportUnrestricted(ctx.permissions),
        { branchId: params.branchId, from, to, page: 1, limit: MAX_DATASET_ROWS + 1 },
      );
      return result.items.map((session) => ({
        closedAt: session.closedAt ? session.closedAt.toISOString().slice(0, 10) : null,
        sessionNo: session.sessionNo,
        branch: session.branch.name,
        branchSapCode: session.branch.sapCode,
        pcountDateTime: reportDateTime(session.createdAt),
        createdBy: session.createdBy.name ?? session.createdBy.email,
        createdByRole: session.createdByRole,
        lineCount: session.lineCount,
        countedCount: session.countedCount,
        varianceCount: session.varianceCount,
      }));
    },
  },
  ops_kpis: {
    canAccess: canSeeOps,
    load: async (ctx) => {
      const fullAccess = hasDashboardFullAccess(ctx.permissions);
      const [kpis, analytics] = await Promise.all([
        getDashboardKpis(ctx.tenantId, ctx.userId, fullAccess),
        getDashboardAnalytics(ctx.tenantId, ctx.userId, fullAccess),
      ]);
      return [
        {
          pendingOrderApprovals: kpis.pendingOrderApprovals,
          deliveryInTransit: kpis.deliveryInTransit,
          stockCount: kpis.stockCount,
          openAtr: kpis.openAtr,
          belowPlanogramCapacity: kpis.belowPlanogramCapacity,
          milBreaches: kpis.milBreaches,
          allocationGapCount: kpis.allocationGapCount,
          draftSuggestedOrders: kpis.draftSuggestedOrders,
          ordersThisMonth: analytics.periodSnapshot.ordersThisMonth,
          salesThisMonth: analytics.periodSnapshot.salesThisMonth,
        },
      ];
    },
  },
  inventory_by_status: {
    canAccess: canSeeOps,
    load: async (ctx) =>
      statusRows(
        (await getDashboardAnalytics(ctx.tenantId, ctx.userId, hasDashboardFullAccess(ctx.permissions)))
          .inventoryByStatus,
      ),
  },
  orders_by_status: {
    canAccess: canSeeOps,
    load: async (ctx) =>
      statusRows(
        (await getDashboardAnalytics(ctx.tenantId, ctx.userId, hasDashboardFullAccess(ctx.permissions)))
          .ordersByStatus,
      ),
  },
  sales_kpis: {
    canAccess: canSeeSalesAnalytics,
    load: async (ctx) => {
      const { kpis } = await loadSalesAnalytics(ctx);
      return [{ ...kpis }];
    },
  },
  sale_status_mix: {
    canAccess: canSeeSalesAnalytics,
    load: async (ctx) => statusRows((await loadSalesAnalytics(ctx)).saleStatusMix),
  },
  atr_return_pipeline: {
    canAccess: canSeeSalesAnalytics,
    load: async (ctx) => statusRows((await loadSalesAnalytics(ctx)).atrReturnPipeline),
  },
  top_branches: {
    canAccess: canSeeSalesAnalytics,
    load: async (ctx) =>
      (await loadSalesAnalytics(ctx)).topBranches.map((r) => ({ name: r.name, value: r.value })),
  },
  top_models: {
    canAccess: canSeeSalesAnalytics,
    load: async (ctx) =>
      (await loadSalesAnalytics(ctx)).topModels.map((r) => ({ name: r.name, value: r.value })),
  },
};

/** Stimulsoft parses DateTime columns; blank strings must arrive as null. */
function normalizeDateCells(key: DatasetKey, rows: DatasetRow[]): DatasetRow[] {
  const dateColumns = DATASET_CATALOG[key].columns.filter((c) => c.type === "date").map((c) => c.name);
  if (dateColumns.length === 0) return rows;
  return rows.map((row) => {
    const next = { ...row };
    for (const name of dateColumns) if (next[name] === "") next[name] = null;
    return next;
  });
}

export function canAccessDataset(key: DatasetKey, permissions: string[]): boolean {
  return DATASETS[key].canAccess(permissions);
}

export function listAccessibleDatasetKeys(permissions: string[]): DatasetKey[] {
  return (Object.keys(DATASETS) as DatasetKey[]).filter((key) => canAccessDataset(key, permissions));
}

export interface LoadedDataset {
  rows: DatasetRow[];
  /** True when rows were cut at MAX_DATASET_ROWS. */
  truncated: boolean;
}

/** Loads one dataset after re-checking access. Throws DatasetAccessError when denied. */
export async function loadDataset(
  key: DatasetKey,
  ctx: DatasetContext,
  params: DatasetParams,
): Promise<LoadedDataset> {
  if (!canAccessDataset(key, ctx.permissions)) {
    throw new DatasetAccessError(`No access to dataset ${key}`);
  }
  const rows = await DATASETS[key].load(ctx, params);
  return {
    rows: normalizeDateCells(key, rows.length > MAX_DATASET_ROWS ? rows.slice(0, MAX_DATASET_ROWS) : rows),
    truncated: rows.length > MAX_DATASET_ROWS,
  };
}
