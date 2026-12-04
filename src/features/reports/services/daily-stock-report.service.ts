import { reasonStatusRepository } from "@/features/reason-status/repositories/reason-status.repository";
import {
  manilaDayWindow,
  manilaTodayIso,
  type ManilaDayWindow,
} from "@/features/orders/utils/manila-calendar";
import {
  WORKBOOK_DAILY_STOCK_HISTORY_NOTE,
  WORKBOOK_DAILY_STOCK_OOS_DAY_COUNT_HEADER,
  WORKBOOK_DAILY_STOCK_RANGE_METRICS,
  WORKBOOK_DAILY_STOCK_TITLE,
  dailyStockSingleDayRowLabel,
} from "@/features/reports/constants/report-headers";
import { prisma } from "@/lib/database/client";
import { buildCsvRow } from "@/lib/shared/csv";

export interface DailyStockReportFilters {
  /** The Manila calendar day to report on. */
  day: ManilaDayWindow;
  branchIds?: string[];
}

export interface DailyStockCsvFilters {
  from: ManilaDayWindow;
  to: ManilaDayWindow;
  branchIds?: string[];
}

export interface DailyStockReportRow {
  date: string;
  branch: string;
  skuCode: string;
  model: string;
  shelfMax: number;
  invQty: number;
  soldQty: number;
}

/** A full year of date columns is the longest file this export builds. */
const MAX_DAILY_STOCK_RANGE_DAYS = 366;

type PlanogramModel = { modelId: string; skuCode: string };
type BranchBlock = { branchId: string; branchName: string; models: PlanogramModel[] };

/** Inclusive Manila dates from `from` through `to`. */
export function eachManilaDate(from: ManilaDayWindow, to: ManilaDayWindow): string[] {
  const dates: string[] = [];
  let cursor = from.date;
  while (cursor <= to.date) {
    dates.push(cursor);
    const window = manilaDayWindow(cursor);
    if (!window) break;
    const next = manilaTodayIso(new Date(window.end.getTime() + 1));
    if (next <= cursor) break;
    cursor = next;
  }
  return dates;
}

export function resolveDailyStockRange(
  fromIso: string,
  toIso?: string,
): { from: ManilaDayWindow; to: ManilaDayWindow } | { error: string } {
  const from = manilaDayWindow(fromIso);
  const to = manilaDayWindow(toIso && toIso.trim().length > 0 ? toIso : fromIso);
  if (!from || !to) return { error: "Date is required" };
  if (from.date > to.date) return { error: "From date must be on or before the to date" };
  if (eachManilaDate(from, to).length > MAX_DAILY_STOCK_RANGE_DAYS) {
    return { error: "Date range cannot be longer than 366 days" };
  }
  return { from, to };
}

function stockKey(branchId: string, modelId: string): string {
  return `${branchId}\0${modelId}`;
}

function soldKey(branchId: string, modelId: string, date: string): string {
  return `${branchId}\0${modelId}\0${date}`;
}

function buildMatrixCsv(headers: string[], rows: (string | number)[][]): string {
  return [
    buildCsvRow([WORKBOOK_DAILY_STOCK_HISTORY_NOTE]),
    buildCsvRow(headers),
    ...rows.map((row) => buildCsvRow(row)),
  ].join("\r\n");
}

export const dailyStockReportService = {
  /** One flat row per planogram entry for the Stimulsoft dataset. The CSV is the matrix from generateCsv. */
  async listRows(tenantId: string, filters: DailyStockReportFilters): Promise<DailyStockReportRow[]> {
    // Manila day bounds regardless of the server's time zone.
    const { start, end, date: dateLabel } = filters.day;

    const stkCode = await reasonStatusRepository.findCodeId(
      tenantId,
      "inventory_system",
      "STK",
    );
    const stkCodeId = stkCode?.id;

    const planograms = await prisma.branchPlanogram.findMany({
      where: {
        tenantId,
        ...(filters.branchIds ? { branchId: { in: filters.branchIds } } : {}),
        OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: end } }],
      },
      include: {
        branch: { select: { name: true } },
        model: { select: { skuCode: true, name: true } },
      },
      orderBy: [{ branch: { name: "asc" } }, { model: { skuCode: "asc" } }],
    });

    const rows: DailyStockReportRow[] = [];

    for (const entry of planograms) {
      const invCount = stkCodeId
        ? await prisma.branchInventory.count({
            where: {
              tenantId,
              branchId: entry.branchId,
              statusCodeId: stkCodeId,
              serialNumber: { modelId: entry.modelId },
            },
          })
        : 0;

      const soldCount = await prisma.branchSalesTransactionDetail.count({
        where: {
          sale: {
            tenantId,
            branchId: entry.branchId,
            createdAt: { gte: start, lte: end },
          },
          OR: [
            { modelId: entry.modelId },
            { serialNumber: { modelId: entry.modelId } },
          ],
        },
      });

      rows.push({
        date: dateLabel,
        branch: entry.branch.name,
        skuCode: entry.model.skuCode,
        model: entry.model.name,
        shelfMax: entry.maxQty,
        invQty: invCount,
        soldQty: soldCount,
      });
    }

    return rows;
  },

  /**
   * Matrix CSV. One day: models as columns, two rows per branch.
   * A range: branch, model, an INV row and a SOLD row, dates as columns, then out-of-stock days.
   * On-hand is current STK only, and only on today's Manila date.
   */
  async generateCsv(tenantId: string, filters: DailyStockCsvFilters) {
    const dates = eachManilaDate(filters.from, filters.to);
    const today = manilaTodayIso();
    const rangeEnd = filters.to.end;

    const stkCode = await reasonStatusRepository.findCodeId(tenantId, "inventory_system", "STK");
    const stkCodeId = stkCode?.id;

    const planograms = await prisma.branchPlanogram.findMany({
      where: {
        tenantId,
        ...(filters.branchIds ? { branchId: { in: filters.branchIds } } : {}),
        OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: rangeEnd } }],
      },
      select: {
        branchId: true,
        modelId: true,
        branch: { select: { name: true } },
        model: { select: { skuCode: true } },
      },
      orderBy: [{ branch: { name: "asc" } }, { model: { skuCode: "asc" } }],
    });

    const branches: BranchBlock[] = [];
    const branchIndex = new Map<string, BranchBlock>();
    const modelById = new Map<string, PlanogramModel>();

    for (const entry of planograms) {
      let block = branchIndex.get(entry.branchId);
      if (!block) {
        block = { branchId: entry.branchId, branchName: entry.branch.name, models: [] };
        branchIndex.set(entry.branchId, block);
        branches.push(block);
      }
      const model = { modelId: entry.modelId, skuCode: entry.model.skuCode };
      block.models.push(model);
      modelById.set(entry.modelId, model);
    }

    branches.sort((a, b) => a.branchName.localeCompare(b.branchName) || a.branchId.localeCompare(b.branchId));
    for (const block of branches) {
      block.models.sort((a, b) => a.skuCode.localeCompare(b.skuCode) || a.modelId.localeCompare(b.modelId));
    }
    const models = [...modelById.values()].sort(
      (a, b) => a.skuCode.localeCompare(b.skuCode) || a.modelId.localeCompare(b.modelId),
    );

    const branchIds = branches.map((block) => block.branchId);
    const modelIds = models.map((model) => model.modelId);
    const invCounts = new Map<string, number>();
    const soldCounts = new Map<string, number>();

    if (branchIds.length > 0 && modelIds.length > 0) {
      const [inventories, sales] = await Promise.all([
        stkCodeId
          ? prisma.branchInventory.findMany({
              where: {
                tenantId,
                branchId: { in: branchIds },
                statusCodeId: stkCodeId,
                serialNumber: { modelId: { in: modelIds } },
              },
              select: { branchId: true, serialNumber: { select: { modelId: true } } },
            })
          : Promise.resolve([]),
        prisma.branchSalesTransactionDetail.findMany({
          where: {
            sale: {
              tenantId,
              branchId: { in: branchIds },
              createdAt: { gte: filters.from.start, lte: filters.to.end },
            },
            OR: [{ modelId: { in: modelIds } }, { serialNumber: { modelId: { in: modelIds } } }],
          },
          select: {
            modelId: true,
            sale: { select: { branchId: true, createdAt: true } },
            serialNumber: { select: { modelId: true } },
          },
        }),
      ]);

      for (const row of inventories) {
        const key = stockKey(row.branchId, row.serialNumber.modelId);
        invCounts.set(key, (invCounts.get(key) ?? 0) + 1);
      }
      for (const row of sales) {
        const matched = new Set<string>();
        if (row.modelId) matched.add(row.modelId);
        if (row.serialNumber?.modelId) matched.add(row.serialNumber.modelId);
        const date = manilaTodayIso(row.sale.createdAt);
        for (const modelId of matched) {
          if (!modelById.has(modelId)) continue;
          const key = soldKey(row.sale.branchId, modelId, date);
          soldCounts.set(key, (soldCounts.get(key) ?? 0) + 1);
        }
      }
    }

    // Past on-hand is not stored. Only today has an INV figure, and only today can be out of stock.
    const invCell = (branchId: string, modelId: string, date: string): string | number => {
      if (date !== today) return "";
      return invCounts.get(stockKey(branchId, modelId)) ?? 0;
    };
    const soldCell = (branchId: string, modelId: string, date: string): number =>
      soldCounts.get(soldKey(branchId, modelId, date)) ?? 0;
    const oosDays = (branchId: string, modelId: string): number => {
      let count = 0;
      for (const date of dates) {
        if (date !== today) continue;
        if ((invCounts.get(stockKey(branchId, modelId)) ?? 0) === 0) count += 1;
      }
      return count;
    };

    if (dates.length === 1) {
      const date = dates[0] ?? filters.from.date;
      const headers = [WORKBOOK_DAILY_STOCK_TITLE, ...models.map((model) => model.skuCode)];
      const rows: (string | number)[][] = [];
      for (const block of branches) {
        const carried = new Set(block.models.map((model) => model.modelId));
        const invRow: (string | number)[] = [dailyStockSingleDayRowLabel(block.branchName, "INV")];
        const soldRow: (string | number)[] = [dailyStockSingleDayRowLabel(block.branchName, "SOLD")];
        for (const model of models) {
          if (!carried.has(model.modelId)) {
            invRow.push("");
            soldRow.push("");
            continue;
          }
          invRow.push(invCell(block.branchId, model.modelId, date));
          soldRow.push(soldCell(block.branchId, model.modelId, date));
        }
        rows.push(invRow, soldRow);
      }
      return buildMatrixCsv(headers, rows);
    }

    const headers = [
      "BRANCH",
      "MODEL",
      "",
      ...dates,
      WORKBOOK_DAILY_STOCK_OOS_DAY_COUNT_HEADER,
    ];
    const rows: (string | number)[][] = [];
    for (const block of branches) {
      for (const model of block.models) {
        const invRow: (string | number)[] = [
          block.branchName,
          model.skuCode,
          WORKBOOK_DAILY_STOCK_RANGE_METRICS[0],
        ];
        const soldRow: (string | number)[] = [
          block.branchName,
          model.skuCode,
          WORKBOOK_DAILY_STOCK_RANGE_METRICS[1],
        ];
        for (const date of dates) {
          invRow.push(invCell(block.branchId, model.modelId, date));
          soldRow.push(soldCell(block.branchId, model.modelId, date));
        }
        invRow.push(oosDays(block.branchId, model.modelId));
        soldRow.push("");
        rows.push(invRow, soldRow);
      }
    }
    return buildMatrixCsv(headers, rows);
  },
};
