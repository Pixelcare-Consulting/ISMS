import { manilaDateTime } from "@/features/orders/utils/manila-calendar";
import { WORKBOOK_PULLOUT_HEADERS } from "@/features/reports/constants/report-headers";
import { reportModelName } from "@/features/reports/lib/report-display";
import {
  emptyReportOrgColumns,
  loadReportOrgColumns,
  reportOrgCells,
} from "@/features/reports/lib/report-org-columns";
import {
  pulloutReportService,
  type PulloutReportFilters,
  type PulloutReportRow,
} from "@/features/reports/services/pullout-report.service";
import { prisma } from "@/lib/database/client";
import { buildCsvContent } from "@/lib/shared/csv";

const LOOKUP_CHUNK = 500;

/** History used only to fill people and times the pull-out header does not store. */
const PULLOUT_CSV_AUDIT_ACTIONS = [
  "pullout.created",
  "pullout.approved",
  "pullout.delivery_updated",
  "pullout.pulled_out",
  "pullout.completed",
] as const;

type PulloutCsvAuditAction = (typeof PULLOUT_CSV_AUDIT_ACTIONS)[number];

interface AuditEvent {
  at: Date;
  name: string;
}

interface PulloutCsvExtra {
  pulloutId: string;
  branchId: string;
  scheduledBy: string;
  reasonCodeBySerial: Map<string, string>;
  approvedBy: string;
  approvedAt: Date | null;
}

interface PulloutCsvContext {
  byPulloutNo: Map<string, PulloutCsvExtra>;
  audits: Map<string, Partial<Record<PulloutCsvAuditAction, AuditEvent>>>;
  org: Awaited<ReturnType<typeof loadReportOrgColumns>>;
}

function text(value: string | null | undefined): string {
  return value?.trim() ?? "";
}

function personName(user: { name: string | null; email: string | null } | null | undefined): string {
  const name = text(user?.name);
  return name || text(user?.email);
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    groups.push(items.slice(index, index + size));
  }
  return groups;
}

function isAuditAction(action: string): action is PulloutCsvAuditAction {
  return (PULLOUT_CSV_AUDIT_ACTIONS as readonly string[]).includes(action);
}

function later(left: AuditEvent | undefined, right: AuditEvent | undefined): AuditEvent | undefined {
  if (!left) return right;
  if (!right) return left;
  return left.at >= right.at ? left : right;
}

function approvalStamp(
  levels: readonly { level: number; approvedAt: Date | null; approvedById: string | null }[],
  names: ReadonlyMap<string, string>,
): { by: string; at: Date | null } {
  const approved = levels
    .filter((level): level is { level: number; approvedAt: Date; approvedById: string | null } => level.approvedAt != null)
    .sort((left, right) => left.approvedAt.getTime() - right.approvedAt.getTime() || left.level - right.level);
  const latest = approved[approved.length - 1];
  if (!latest) return { by: "", at: null };
  const seen = new Set<string>();
  const people: string[] = [];
  for (const level of approved) {
    const name = level.approvedById ? names.get(level.approvedById) ?? "" : "";
    if (!name || seen.has(name)) continue;
    seen.add(name);
    people.push(name);
  }
  return { by: people.join(", "), at: latest.approvedAt };
}

async function loadUserNames(tenantId: string, userIds: readonly (string | null)[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const ids = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
  for (const group of chunks(ids, LOOKUP_CHUNK)) {
    const users = await prisma.user.findMany({
      where: { tenantId, id: { in: group } },
      select: { id: true, name: true, email: true },
    });
    for (const user of users) names.set(user.id, personName(user));
  }
  return names;
}

async function loadAudits(
  tenantId: string,
  pulloutIds: readonly string[],
): Promise<Map<string, Partial<Record<PulloutCsvAuditAction, AuditEvent>>>> {
  const audits = new Map<string, Partial<Record<PulloutCsvAuditAction, AuditEvent>>>();
  for (const group of chunks(pulloutIds, LOOKUP_CHUNK)) {
    const entries = await prisma.auditLog.findMany({
      where: {
        tenantId,
        entityType: "BranchPullout",
        entityId: { in: [...group] },
        action: { in: [...PULLOUT_CSV_AUDIT_ACTIONS] },
      },
      select: {
        entityId: true,
        action: true,
        createdAt: true,
        user: { select: { name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    for (const entry of entries) {
      if (!entry.entityId || !isAuditAction(entry.action)) continue;
      const bucket = audits.get(entry.entityId) ?? {};
      if (bucket[entry.action]) {
        audits.set(entry.entityId, bucket);
        continue;
      }
      bucket[entry.action] = { at: entry.createdAt, name: personName(entry.user) };
      audits.set(entry.entityId, bucket);
    }
  }
  return audits;
}

async function loadContext(tenantId: string, rows: readonly PulloutReportRow[]): Promise<PulloutCsvContext> {
  const pulloutNos = [...new Set(rows.map((row) => row.pulloutNo))];
  const sources = [];
  for (const group of chunks(pulloutNos, LOOKUP_CHUNK)) {
    const found = await prisma.branchPullout.findMany({
      where: { tenantId, pulloutNo: { in: group } },
      select: {
        id: true,
        pulloutNo: true,
        branchId: true,
        scheduledBy: { select: { name: true, email: true } },
        approvalLevels: {
          select: { level: true, approvedAt: true, approvedById: true },
          orderBy: { level: "asc" },
        },
        lines: {
          select: {
            reasonCode: { select: { code: true } },
            serialNumber: { select: { serialNo: true } },
          },
        },
      },
    });
    sources.push(...found);
  }

  const names = await loadUserNames(
    tenantId,
    sources.flatMap((source) => source.approvalLevels.map((level) => level.approvedById)),
  );
  const byPulloutNo = new Map<string, PulloutCsvExtra>();
  for (const source of sources) {
    const approval = approvalStamp(source.approvalLevels, names);
    const reasonCodeBySerial = new Map<string, string>();
    for (const line of source.lines) {
      reasonCodeBySerial.set(line.serialNumber.serialNo, text(line.reasonCode?.code));
    }
    byPulloutNo.set(source.pulloutNo, {
      pulloutId: source.id,
      branchId: source.branchId,
      scheduledBy: personName(source.scheduledBy),
      reasonCodeBySerial,
      approvedBy: approval.by,
      approvedAt: approval.at,
    });
  }

  const branchIds = [...new Set(sources.map((source) => source.branchId))];
  const [audits, org] = await Promise.all([
    loadAudits(tenantId, sources.map((source) => source.id)),
    loadReportOrgColumns(tenantId, branchIds),
  ]);
  return { byPulloutNo, audits, org };
}

function workbookRow(row: PulloutReportRow, context: PulloutCsvContext): string[] {
  const extra = context.byPulloutNo.get(row.pulloutNo);
  const audit = extra ? context.audits.get(extra.pulloutId) : undefined;
  const org = extra ? context.org.get(extra.branchId) ?? emptyReportOrgColumns() : emptyReportOrgColumns();
  const approvedAudit = audit?.["pullout.approved"];
  const createdAudit = audit?.["pullout.created"];
  const scheduledAudit = audit?.["pullout.delivery_updated"];
  const pulled = later(audit?.["pullout.pulled_out"], audit?.["pullout.completed"]);

  const approvedAt = extra?.approvedAt
    ? manilaDateTime(extra.approvedAt).dateTime
    : approvedAudit
      ? manilaDateTime(approvedAudit.at).dateTime
      : "";
  const cells = [
    row.date,
    row.reason,
    extra?.reasonCodeBySerial.get(row.serialNo) ?? "",
    org.dealerName,
    row.branch,
    row.pulloutNo,
    reportModelName({ name: row.model, skuCode: row.skuCode }),
    row.serialNo,
    row.condition,
    row.remarks,
    row.problemDescription,
    row.classification,
    row.packingCondition,
    row.accessoryCompleteness,
    row.status,
    row.createdBy || createdAudit?.name || "",
    row.createdAt,
    extra?.approvedBy || approvedAudit?.name || "",
    approvedAt,
    extra?.scheduledBy || (row.scheduledAt ? scheduledAudit?.name ?? "" : ""),
    row.scheduledAt,
    pulled ? manilaDateTime(pulled.at).dateTime : "",
    row.waybillNo,
    row.courier,
    row.actualPulloutDate,
    row.sapDocument,
    row.sapDocDate,
    ...reportOrgCells(org),
  ];
  if (cells.length !== WORKBOOK_PULLOUT_HEADERS.length) {
    throw new Error("Pull-out CSV row does not match the workbook headers");
  }
  return cells;
}

export const pulloutReportCsvService = {
  /**
   * One workbook row per pull-out line. The line set is `listRows`, so the CSV
   * matches the preview's date, status, branch, and unit filters.
   */
  async generateCsv(tenantId: string, filters: PulloutReportFilters): Promise<string> {
    const rows = await pulloutReportService.listRows(tenantId, filters);
    if (rows.length === 0) return buildCsvContent([...WORKBOOK_PULLOUT_HEADERS], []);
    const context = await loadContext(tenantId, rows);
    return buildCsvContent([...WORKBOOK_PULLOUT_HEADERS], rows.map((row) => workbookRow(row, context)));
  },
};
