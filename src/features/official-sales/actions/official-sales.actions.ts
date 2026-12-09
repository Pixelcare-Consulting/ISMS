"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { OfficialSalesReportFilter } from "@/features/official-sales/repositories/official-sales.repository";
import { officialSalesService } from "@/features/official-sales/services/official-sales.service";
import { officialSalesKpiService } from "@/features/official-sales/services/official-sales-kpi.service";
import { requireAnyPermission, requirePermission } from "@/lib/auth/permissions";
import { parseDateRangeFilter } from "@/utils/date-range-filter";

const reportFilterSchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  dealer: z.string().trim().max(200).optional(),
  status: z.enum(["pending", "success", "error"]).optional(),
});

/** Drops malformed dates and blank values; the same filter feeds the list and the download. */
function toReportFilter(input: z.infer<typeof reportFilterSchema>): OfficialSalesReportFilter {
  const range = parseDateRangeFilter(input);
  return {
    ...range,
    ...(input.dealer ? { dealer: input.dealer } : {}),
    ...(input.status ? { status: input.status } : {}),
  };
}

export async function listOfficialSalesDealersAction() {
  const session = await requireAnyPermission([
    "official_sales.view",
    "official_sales.manage",
  ]);
  return officialSalesService.listDealers(session.user.tenantId);
}

export async function listOfficialSalesStagingAction(
  filter: OfficialSalesReportFilter = {},
) {
  const session = await requireAnyPermission([
    "official_sales.view",
    "official_sales.manage",
  ]);
  const rows = await officialSalesService.listStaging(
    session.user.tenantId,
    toReportFilter(filter),
  );
  return rows.map((row) => ({
    id: row.id,
    serial: row.serial,
    drDate: row.drDate ? row.drDate.toISOString().slice(0, 10) : null,
    drNo: row.drNo,
    siDate: row.siDate ? row.siDate.toISOString().slice(0, 10) : null,
    siNo: row.siNo,
    branchSold: row.branchSold,
    action: row.action,
    dealer: row.dealer,
    brand: row.brand,
    itemModel: row.itemModel,
    saleAmount:
      row.saleAmount == null ? null : row.saleAmount.toString(),
    packageName: row.packageName,
    result: row.result,
    status: row.status,
    processedAt: row.processedAt?.toISOString() ?? null,
    batchFileName: row.batch.fileName,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function exportOfficialSalesReportAction(input: unknown) {
  const session = await requireAnyPermission([
    "official_sales.view",
    "official_sales.manage",
  ]);
  const parsed = reportFilterSchema.safeParse(input ?? {});
  if (!parsed.success) return { error: "Invalid report filters" as const };

  const filter = toReportFilter(parsed.data);
  if (filter.from && filter.to && filter.to < filter.from) {
    return { error: "The end date must be on or after the start date." as const };
  }

  try {
    const report = await officialSalesService.buildReport(session.user.tenantId, filter);
    if ("error" in report) return { error: report.error };
    const range = [filter.from, filter.to].filter(Boolean).join("-to-");
    return {
      success: true as const,
      base64: report.buffer.toString("base64"),
      rowCount: report.rowCount,
      filename: `official-sales${range ? `-${range}` : ""}.xlsx`,
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Report failed" };
  }
}

export async function uploadOfficialSalesAction(formData: FormData) {
  const session = await requirePermission("official_sales.manage");
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { error: "Choose an Excel or CSV file" };
  }
  const name = file.name.toLowerCase();
  if (!name.endsWith(".xlsx") && !name.endsWith(".xls") && !name.endsWith(".csv")) {
    return { error: "Accepted formats: .xlsx, .xls, .csv" };
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await officialSalesService.upload(
      session.user.tenantId,
      session.user.id,
      { name: file.name, buffer },
    );
    revalidatePath("/reports/official-sales");
    return { success: true as const, ...result };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Upload failed" };
  }
}

export async function clearOfficialSalesTempAction() {
  const session = await requirePermission("official_sales.manage");
  try {
    const deleted = await officialSalesService.clearTemp(
      session.user.tenantId,
      session.user.id,
    );
    revalidatePath("/reports/official-sales");
    return { success: true as const, deleted };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Clear failed" };
  }
}

/** Returns the workbook base64-encoded — server action results must be serializable. */
export async function downloadOfficialSalesTemplateAction(): Promise<string> {
  await requirePermission("official_sales.manage");
  const workbook = await officialSalesService.buildTemplate();
  return workbook.toString("base64");
}

/**
 * Rows are heavy (each moves inventory and writes a sale), so one call processes at
 * most `PROCESS_BATCH_SIZE` of them and reports `remaining`. The client repeats the
 * call while that is true, which keeps any single request well inside the timeout.
 */
const PROCESS_BATCH_SIZE = 100;

export async function processOfficialSalesAction(input?: { rowIds?: string[] }) {
  const session = await requirePermission("official_sales.manage");
  const parsed = z
    .object({ rowIds: z.array(z.string()).optional() })
    .safeParse(input ?? {});
  if (!parsed.success) return { error: "Invalid input" };

  try {
    const result = await officialSalesService.processRows(
      session.user.tenantId,
      session.user.id,
      parsed.data.rowIds,
      { limit: PROCESS_BATCH_SIZE },
    );
    revalidatePath("/reports/official-sales");
    return { success: true as const, ...result };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Process failed" };
  }
}

export async function getOfficialSalesKpisAction() {
  const session = await requireAnyPermission([
    "official_sales.view",
    "official_sales.manage",
  ]);
  return officialSalesKpiService.getKpis(session.user.tenantId);
}

export async function deleteOfficialSalesRowsAction(input: { rowIds: string[] }) {
  const session = await requirePermission("official_sales.manage");
  const parsed = z
    .object({ rowIds: z.array(z.string().min(1)).min(1) })
    .safeParse(input);
  if (!parsed.success) return { error: "Select at least one row to delete" };

  try {
    const deleted = await officialSalesService.deleteRows(
      session.user.tenantId,
      session.user.id,
      parsed.data.rowIds,
    );
    revalidatePath("/reports/official-sales");
    return { success: true as const, deleted };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Delete failed" };
  }
}
