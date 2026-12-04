import { WORKBOOK_TRANSFER_HEADERS } from "@/features/reports/constants/report-headers";
import { transferWorkbookCells } from "@/features/reports/lib/transfer-report-rows";
import { prisma } from "@/lib/database/client";
import { buildCsvContent } from "@/lib/shared/csv";

export interface TransferReportFilters {
  from?: Date;
  to?: Date;
  branchIds?: string[];
}

function formatDate(value: Date | null | undefined): string {
  if (!value) return "";
  return value.toISOString().slice(0, 10);
}

function transferWhere(tenantId: string, filters: TransferReportFilters) {
  return {
    tenantId,
    ...(filters.branchIds
      ? {
          OR: [
            { fromBranchId: { in: filters.branchIds } },
            { toBranchId: { in: filters.branchIds } },
          ],
        }
      : {}),
    ...(filters.from || filters.to
      ? {
          createdAt: {
            ...(filters.from ? { gte: filters.from } : {}),
            ...(filters.to ? { lte: filters.to } : {}),
          },
        }
      : {}),
  };
}

export interface TransferReportRow {
  transferNo: string;
  fromBranch: string;
  toBranch: string;
  status: string;
  date: string;
  notes: string;
}

export const transferReportService = {
  /**
   * One row per transfer for the Stimulsoft `transfers` dataset.
   * The CSV uses listWorkbookRows (one row per line) so this preview shape stays.
   */
  async listRows(tenantId: string, filters: TransferReportFilters = {}): Promise<TransferReportRow[]> {
    const transfers = await prisma.branchTransfer.findMany({
      where: transferWhere(tenantId, filters),
      include: {
        fromBranch: { select: { name: true } },
        toBranch: { select: { name: true } },
        statusCode: { select: { code: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return transfers.map((t) => ({
      transferNo: t.transferNo,
      fromBranch: t.fromBranch.name,
      toBranch: t.toBranch.name,
      status: t.statusCode.name ?? t.statusCode.code,
      date: formatDate(t.createdAt),
      notes: t.notes ?? "",
    }));
  },

  /** Workbook CSV rows. One row per transfer line. Not the Stimulsoft dataset. */
  async listWorkbookRows(
    tenantId: string,
    filters: TransferReportFilters = {},
  ): Promise<string[][]> {
    const lines = await prisma.branchTransferLine.findMany({
      where: { transfer: transferWhere(tenantId, filters) },
      include: {
        transfer: {
          include: {
            fromBranch: { select: { name: true, dealer: { select: { name: true } } } },
            toBranch: { select: { name: true, dealer: { select: { name: true } } } },
            statusCode: { select: { code: true, name: true } },
            createdBy: { select: { name: true, email: true } },
            approvalLevels: {
              select: { level: true, approvedAt: true, approvedById: true },
            },
          },
        },
        serialNumber: {
          select: {
            serialNo: true,
            model: { select: { name: true, skuCode: true } },
          },
        },
        decidedBy: { select: { name: true, email: true } },
      },
      orderBy: [{ transfer: { createdAt: "desc" } }, { id: "asc" }],
    });

    const approverIds = [
      ...new Set(
        lines.flatMap((line) =>
          line.transfer.approvalLevels
            .map((level) => level.approvedById)
            .filter((id): id is string => Boolean(id)),
        ),
      ),
    ];
    const approvers =
      approverIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: approverIds } },
            select: { id: true, name: true, email: true },
          })
        : [];
    const approverById = new Map(approvers.map((user) => [user.id, user]));

    return lines.map((line) => transferWorkbookCells(line, approverById));
  },

  async generateCsv(tenantId: string, filters: TransferReportFilters = {}) {
    const rows = await this.listWorkbookRows(tenantId, filters);
    return buildCsvContent([...WORKBOOK_TRANSFER_HEADERS], rows);
  },
};
