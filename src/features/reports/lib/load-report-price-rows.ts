import type { ReportPriceListRow } from "@/features/reports/lib/report-price-list";
import { prisma } from "@/lib/database/client";

const PRICE_LOOKUP_CHUNK = 500;

/** Active-price inputs for each model, chunked so one export does not send an unbounded `IN`. */
export async function loadReportPriceRowsByModel(
  tenantId: string,
  modelIds: readonly string[],
): Promise<Map<string, ReportPriceListRow[]>> {
  const ids = [...new Set(modelIds.filter((id) => id.length > 0))];
  const byModel = new Map<string, ReportPriceListRow[]>();
  if (ids.length === 0) return byModel;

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
      list.push({
        amount: row.amount,
        periodStart: row.periodStart,
        periodEnd: row.periodEnd,
        packageTypeId: row.packageTypeId,
      });
      byModel.set(row.modelId, list);
    }
  }

  return byModel;
}
