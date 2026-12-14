import { manilaDateTime } from "@/features/orders/utils/manila-calendar";
import { WORKBOOK_MY_SALES_HEADERS } from "@/features/reports/constants/report-headers";
import { reportModelName } from "@/features/reports/lib/report-display";
import { mySalesStatusText } from "@/features/reports/lib/my-sales-status";
import { requestCoversLine } from "@/features/sales/constants/return-history-status";
import { prisma } from "@/lib/database/client";

export interface MySalesReportDocument {
  branchName: string;
  generatedBy: string;
  generatedAt: string;
  salesPeriod: string;
  /** Cells in {@link WORKBOOK_MY_SALES_HEADERS} order. */
  lines: string[][];
  /** Model rows, then a TOTAL row, in the totals-header order. */
  totals: string[][];
}

export interface MySalesReportBuildInput {
  tenantId: string;
  branchId: string;
  branchName: string;
  from: Date;
  to: Date;
  salesPeriod: string;
  generatedBy: string;
  generatedAt: string;
}

interface MoneySource {
  toString(): string;
}

function text(value: string | null | undefined): string {
  return value?.trim() ?? "";
}

function personName(user: { name: string | null; email: string | null } | null | undefined): string {
  const name = text(user?.name);
  return name || text(user?.email);
}

function toCents(value: MoneySource | number | null | undefined): number {
  if (value == null) return 0;
  const parsed = typeof value === "number" ? value : Number(value.toString());
  if (!Number.isFinite(parsed)) return 0;
  return Math.round(parsed * 100);
}

export function formatReportAmount(cents: number): string {
  const negative = cents < 0;
  const fixed = (Math.abs(cents) / 100).toFixed(2);
  const [whole, fraction] = fixed.split(".");
  const grouped = (whole ?? "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${grouped}.${fraction ?? "00"}`;
}

function modelLabel(model: { name: string; skuCode: string } | null): string {
  return reportModelName(model);
}

function linePriceCents(line: {
  modelPrice: MoneySource | null;
  amount: MoneySource | null;
  saleAmount: MoneySource | null;
}): number {
  if (line.modelPrice != null) return toCents(line.modelPrice);
  if (line.amount != null) return toCents(line.amount);
  return toCents(line.saleAmount);
}

function replacementTransacted(
  replacements: readonly { originalSerialNumberId: string | null; transactedAt: Date | null }[],
  serialNumberId: string | null,
): boolean {
  return replacements.some((replacement) => {
    if (replacement.transactedAt == null) return false;
    if (serialNumberId) return replacement.originalSerialNumberId === serialNumberId;
    return replacement.originalSerialNumberId == null;
  });
}

/** A finished return on the unit the line holds now; a same-invoice replacement's new unit has none. */
function hasCompletedReturn(
  requests: readonly {
    status: string;
    saleDetailId: string | null;
    returnedSerialNumberId?: string | null;
  }[],
  line: { id: string; serialNumberId: string | null },
): boolean {
  return requests.some((request) => request.status === "completed" && requestCoversLine(request, line));
}

function summaryRows(totals: Map<string, { qty: number; cents: number }>): string[][] {
  const models = [...totals.entries()].sort((a, b) => {
    if (!a[0]) return 1;
    if (!b[0]) return -1;
    return a[0].localeCompare(b[0], undefined, { sensitivity: "base" });
  });
  let qty = 0;
  let cents = 0;
  const rows = models.map(([model, total]) => {
    qty += total.qty;
    cents += total.cents;
    const amount = formatReportAmount(total.cents);
    return [model, String(total.qty), amount, amount];
  });
  const grand = formatReportAmount(cents);
  rows.push(["TOTAL", String(qty), grand, grand]);
  return rows;
}

export const mySalesReportService = {
  /**
   * One row per sale line for one branch and Manila date window.
   * A line with no transaction date is included by the time it was created.
   */
  async build(input: MySalesReportBuildInput): Promise<MySalesReportDocument> {
    const window = { gte: input.from, lte: input.to };
    const details = await prisma.branchSalesTransactionDetail.findMany({
      where: {
        sale: {
          tenantId: input.tenantId,
          branchId: input.branchId,
          OR: [
            { transactionDate: window },
            { AND: [{ transactionDate: null }, { createdAt: window }] },
          ],
        },
      },
      select: {
        id: true,
        serialNumberId: true,
        modelPrice: true,
        saleAmount: true,
        amount: true,
        brand: { select: { name: true } },
        model: { select: { name: true, skuCode: true } },
        serialNumber: { select: { serialNo: true } },
        packageType: { select: { name: true } },
        statusCode: { select: { code: true } },
        sale: {
          select: {
            transactionDate: true,
            createdAt: true,
            customerName: true,
            siTrans: true,
            infoSlipVsoRrReleased: true,
            branch: { select: { name: true } },
            createdBy: { select: { name: true, email: true } },
            paymentType: { select: { name: true } },
            packageType: { select: { name: true } },
            customerDeliveryMethod: { select: { name: true } },
            returnRequests: { select: { status: true, saleDetailId: true, returnedSerialNumberId: true } },
            replacements: { select: { originalSerialNumberId: true, transactedAt: true } },
          },
        },
      },
      orderBy: [
        { sale: { transactionDate: "asc" } },
        { sale: { createdAt: "asc" } },
        { createdAt: "asc" },
      ],
    });

    const totals = new Map<string, { qty: number; cents: number }>();
    const lines = details.map((detail) => {
      const cents = linePriceCents(detail);
      const model = modelLabel(detail.model);
      const current = totals.get(model) ?? { qty: 0, cents: 0 };
      current.qty += 1;
      current.cents += cents;
      totals.set(model, current);
      const cells = [
        mySalesStatusText({
          statusCode: detail.statusCode?.code,
          hasCompletedReturn: hasCompletedReturn(detail.sale.returnRequests, detail),
          replacementTransacted: replacementTransacted(detail.sale.replacements, detail.serialNumberId),
        }),
        manilaDateTime(detail.sale.transactionDate ?? detail.sale.createdAt).date,
        text(detail.sale.customerName),
        detail.sale.branch.name,
        personName(detail.sale.createdBy),
        text(detail.brand?.name),
        model,
        text(detail.serialNumber?.serialNo),
        text(detail.sale.siTrans),
        text(detail.sale.infoSlipVsoRrReleased),
        formatReportAmount(cents),
        text(detail.sale.paymentType?.name),
        text(detail.packageType?.name) || text(detail.sale.packageType?.name),
        text(detail.sale.customerDeliveryMethod?.name),
      ];
      if (cells.length !== WORKBOOK_MY_SALES_HEADERS.length) {
        throw new Error("My Sales row does not match the workbook headers");
      }
      return cells;
    });

    return {
      branchName: input.branchName,
      generatedBy: input.generatedBy,
      generatedAt: input.generatedAt,
      salesPeriod: input.salesPeriod,
      lines,
      totals: summaryRows(totals),
    };
  },
};
