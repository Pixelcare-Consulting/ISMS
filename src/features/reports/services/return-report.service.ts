import {
  WORKBOOK_BRANCH_RETURN_HEADERS,
  WORKBOOK_SERVICE_RETURN_HEADERS,
} from "@/features/reports/constants/report-headers";
import { reportDate, reportMoney, reportPersonName } from "@/features/reports/lib/report-display";
import {
  branchReturnRow,
  EMPTY_RETURN_REPLACEMENT,
  isServiceReturnRequest,
  pickLatestReplacement,
  returnRequestStatusLabel,
  serviceReturnRow,
  type ReturnReportKind,
  type ReturnReportOriginal,
  type ReturnReportReplacement,
} from "@/features/reports/lib/return-report-rows";
import type { ReportInstantRange } from "@/features/reports/lib/workbook-report-math";
import { prisma } from "@/lib/database/client";
import { buildCsvContent } from "@/lib/shared/csv";

export type { ReturnReportKind };

export type ReturnReportFilters = {
  branchIds?: string[];
  range: ReportInstantRange;
};

const detailSelect = {
  id: true,
  modelPrice: true,
  serialNumberId: true,
  serialNumber: { select: { serialNo: true, model: { select: { skuCode: true } } } },
  model: { select: { skuCode: true } },
} as const;

const replacementSelect = {
  originalSerialNumberId: true,
  originalModelPrice: true,
  originalInvoiceDate: true,
  originalInvoiceNo: true,
  replacementAmount: true,
  replacementInvoiceDate: true,
  replacementInvoiceNo: true,
  transactedAt: true,
  createdAt: true,
  replacementSerialNumber: { select: { serialNo: true, model: { select: { skuCode: true } } } },
  replacementDealer: { select: { name: true } },
  replacementBranch: { select: { name: true } },
  transactedBy: { select: { name: true, email: true } },
} as const;

export const returnReportService = {
  /**
   * Service: document type is a service return/replacement, or `serviceCenterId` is set.
   * Branch: every other return request. Date range is the request's created date.
   */
  async generateCsv(
    tenantId: string,
    kind: ReturnReportKind,
    filters: ReturnReportFilters,
  ): Promise<string> {
    const headers =
      kind === "service" ? WORKBOOK_SERVICE_RETURN_HEADERS : WORKBOOK_BRANCH_RETURN_HEADERS;
    if (filters.branchIds && filters.branchIds.length === 0) {
      return buildCsvContent([...headers], []);
    }

    const createdAt =
      filters.range.from || filters.range.to
        ? {
            createdAt: {
              ...(filters.range.from ? { gte: filters.range.from } : {}),
              ...(filters.range.to ? { lte: filters.range.to } : {}),
            },
          }
        : {};

    const requests = await prisma.branchReturnRequest.findMany({
      where: {
        tenantId,
        ...createdAt,
        ...(filters.branchIds ? { sale: { branchId: { in: filters.branchIds } } } : {}),
      },
      select: {
        status: true,
        createdAt: true,
        serviceCenterId: true,
        problemDescriptionText: true,
        dealerRsNo: true,
        serviceApprovalCode: true,
        actualDateReturned: true,
        documentType: { select: { name: true } },
        returnType: { select: { name: true } },
        serviceCenter: { select: { name: true } },
        requestedBy: { select: { name: true, email: true } },
        saleDetail: { select: detailSelect },
        sale: {
          select: {
            transactionDate: true,
            siTrans: true,
            modelPrice: true,
            branch: { select: { name: true, dealer: { select: { name: true } } } },
            details: { select: detailSelect, orderBy: { createdAt: "asc" } },
            replacements: { select: replacementSelect },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const wantService = kind === "service";
    const rows: string[][] = [];
    for (const request of requests) {
      const service = isServiceReturnRequest({
        documentTypeName: request.documentType?.name,
        serviceCenterId: request.serviceCenterId,
      });
      if (service !== wantService) continue;

      const detail = request.saleDetail ?? request.sale.details[0] ?? null;
      const serialNumberId = detail?.serialNumberId ?? null;
      const replacement = pickLatestReplacement(request.sale.replacements, serialNumberId);
      const original = originalCells(request, detail, replacement);
      if (kind === "service") {
        rows.push(serviceReturnRow(original, request.serviceCenter?.name ?? ""));
        continue;
      }
      rows.push(branchReturnRow(original, replacementCells(replacement)));
    }

    return buildCsvContent([...headers], rows);
  },
};

type SaleDetail = {
  modelPrice: { toString(): string } | null;
  serialNumber: { serialNo: string; model: { skuCode: string } | null } | null;
  model: { skuCode: string } | null;
};

type ReplacementRow = {
  originalModelPrice: { toString(): string } | null;
  originalInvoiceDate: Date | null;
  originalInvoiceNo: string | null;
  replacementAmount: { toString(): string } | null;
  replacementInvoiceDate: Date | null;
  replacementInvoiceNo: string | null;
  transactedAt: Date | null;
  replacementSerialNumber: { serialNo: string; model: { skuCode: string } | null } | null;
  replacementDealer: { name: string } | null;
  replacementBranch: { name: string } | null;
  transactedBy: { name: string | null; email: string | null } | null;
};

function originalCells(
  request: {
    status: Parameters<typeof returnRequestStatusLabel>[0];
    createdAt: Date;
    problemDescriptionText: string | null;
    dealerRsNo: string | null;
    serviceApprovalCode: string | null;
    actualDateReturned: Date | null;
    documentType: { name: string } | null;
    returnType: { name: string } | null;
    requestedBy: { name: string | null; email: string | null };
    sale: {
      transactionDate: Date | null;
      siTrans: string | null;
      modelPrice: { toString(): string } | null;
      branch: { name: string; dealer: { name: string } | null };
    };
  },
  detail: SaleDetail | null,
  replacement: ReplacementRow | null,
): ReturnReportOriginal {
  return {
    dealerName: request.sale.branch.dealer?.name ?? "",
    branchName: request.sale.branch.name,
    skuCode: detail?.serialNumber?.model?.skuCode ?? detail?.model?.skuCode ?? "",
    serialNo: detail?.serialNumber?.serialNo ?? "",
    modelPrice: reportMoney(
      replacement?.originalModelPrice ?? detail?.modelPrice ?? request.sale.modelPrice,
    ),
    invoiceDate: reportDate(replacement?.originalInvoiceDate ?? request.sale.transactionDate),
    invoiceNo: replacement?.originalInvoiceNo ?? request.sale.siTrans ?? "",
    dealerRsNo: request.dealerRsNo ?? "",
    dateReturned: reportDate(request.actualDateReturned),
    status: returnRequestStatusLabel(request.status),
    dateCreated: reportDate(request.createdAt),
    createdBy: reportPersonName(request.requestedBy),
    serviceApprovalCode: request.serviceApprovalCode ?? "",
    problemDescription: request.problemDescriptionText ?? "",
    typeName: request.returnType?.name ?? "",
    documentTypeName: request.documentType?.name ?? "",
  };
}

function replacementCells(replacement: ReplacementRow | null): ReturnReportReplacement {
  if (!replacement) return EMPTY_RETURN_REPLACEMENT;
  return {
    transactedDate: reportDate(replacement.transactedAt),
    transactedBy: reportPersonName(replacement.transactedBy),
    dealerName: replacement.replacementDealer?.name ?? "",
    branchName: replacement.replacementBranch?.name ?? "",
    skuCode: replacement.replacementSerialNumber?.model?.skuCode ?? "",
    serialNo: replacement.replacementSerialNumber?.serialNo ?? "",
    amount: reportMoney(replacement.replacementAmount),
    invoiceDate: reportDate(replacement.replacementInvoiceDate),
    invoiceNo: replacement.replacementInvoiceNo ?? "",
  };
}
