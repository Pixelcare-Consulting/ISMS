import { reportModelName } from "@/features/reports/lib/report-display";

type NamedUser = {
  name: string | null;
  email: string;
};

type TransferApprovalLevel = {
  level: number;
  approvedAt: Date | null;
  approvedById: string | null;
};

/** One transfer line, shaped for the workbook CSV. The Stimulsoft preview stays one row per transfer. */
export type TransferWorkbookLine = {
  requestRemarks: string | null;
  decision: string;
  decidedAt: Date | null;
  decidedBy: NamedUser | null;
  serialNumber: {
    serialNo: string;
    model: { name: string | null; skuCode: string | null } | null;
  };
  transfer: {
    createdAt: Date;
    transferNo: string;
    fromBranch: { name: string; dealer: { name: string } | null };
    toBranch: { name: string; dealer: { name: string } | null };
    statusCode: { code: string; name: string | null };
    createdBy: NamedUser | null;
    approvalLevels: readonly TransferApprovalLevel[];
  };
};

function formatDate(value: Date | null | undefined): string {
  if (!value) return "";
  return value.toISOString().slice(0, 10);
}

function formatDateTime(value: Date | null | undefined): string {
  if (!value) return "";
  return value.toISOString().replace("T", " ").slice(0, 19);
}

function personName(user: NamedUser | null | undefined): string {
  if (!user) return "";
  const name = user.name?.trim() ?? "";
  return name.length > 0 ? name : user.email;
}

function latestApproval(levels: readonly TransferApprovalLevel[]): TransferApprovalLevel | null {
  let best: TransferApprovalLevel | null = null;
  for (const level of levels) {
    if (!level.approvedAt) continue;
    if (
      !best ||
      !best.approvedAt ||
      level.approvedAt > best.approvedAt ||
      (level.approvedAt.getTime() === best.approvedAt.getTime() && level.level > best.level)
    ) {
      best = level;
    }
  }
  return best;
}

/** One CSV row for one transfer line. Map each line; do not collapse a transfer to a single row. */
export function transferWorkbookCells(
  line: TransferWorkbookLine,
  approverById: ReadonlyMap<string, NamedUser>,
): string[] {
  const transfer = line.transfer;
  const approval = latestApproval(transfer.approvalLevels);
  const accepted = line.decision.trim().toLowerCase() === "accepted";
  const model = line.serialNumber.model;
  return [
    formatDate(transfer.createdAt),
    transfer.fromBranch.dealer?.name ?? "",
    transfer.fromBranch.name,
    transfer.toBranch.dealer?.name ?? "",
    transfer.toBranch.name,
    transfer.transferNo,
    reportModelName(model),
    line.serialNumber.serialNo,
    line.requestRemarks ?? "",
    transfer.statusCode.name ?? transfer.statusCode.code,
    personName(transfer.createdBy),
    formatDateTime(transfer.createdAt),
    personName(approval?.approvedById ? approverById.get(approval.approvedById) : null),
    formatDateTime(approval?.approvedAt),
    accepted ? personName(line.decidedBy) : "",
    accepted ? formatDateTime(line.decidedAt) : "",
  ];
}
