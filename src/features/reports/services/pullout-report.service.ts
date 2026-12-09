import type { Prisma } from "@/lib/database/generated/prisma/client";

import { formatPulloutSapDoc } from "@/features/logistics/lib/pullout-sap-document";
import { manilaDateTime } from "@/features/orders/utils/manila-calendar";
import {
  PULLOUT_REPORT_GROUP_CODES,
  PULLOUT_REPORT_GROUP_DATE_ACTIONS,
  pulloutReportGroup,
  type PulloutReportCondition,
  type PulloutReportSapStatus,
  type PulloutReportStatusGroup,
} from "@/features/reports/constants/pullout-report";
import { prisma } from "@/lib/database/client";

const ENTITY_TYPE = "BranchPullout";

export interface PulloutReportFilters {
  /** Status date on or after (inclusive). See `pulloutStatusDate`. */
  from: Date;
  /** Status date on or before (inclusive). */
  to: Date;
  statusGroups: readonly PulloutReportStatusGroup[];
  /** Undefined: every branch. */
  branchIds?: string[];
  /** Unit filters: a pull-out is listed with only its matching units. Empty or undefined: all. */
  conditions?: readonly PulloutReportCondition[];
  reasonCodeIds?: readonly string[];
  sapStatus?: PulloutReportSapStatus;
}

/** One row per unit; the pull-out's own fields repeat on each of its units. */
export interface PulloutReportRow {
  /** Status date, YYYY-MM-DD, Manila. */
  date: string;
  /** Status date, YYYY-MM-DD HH:mm, Manila. */
  statusDate: string;
  pulloutNo: string;
  branch: string;
  status: string;
  /** YYYY-MM-DD HH:mm, Manila. */
  createdAt: string;
  createdBy: string;
  waybillNo: string;
  courier: string;
  /** YYYY-MM-DD HH:mm, Manila, or blank. */
  scheduledAt: string;
  /** YYYY-MM-DD, or blank. */
  actualPulloutDate: string;
  /** Every unit on the pull-out, not only the ones the unit filters kept. */
  unitCount: number;
  /** The printed group header: the pull-out's fields on one line. */
  pulloutLabel: string;
  serialNo: string;
  skuCode: string;
  model: string;
  condition: string;
  reason: string;
  problemDescription: string;
  classification: string;
  packingCondition: string;
  accessoryCompleteness: string;
  remarks: string;
  /** "IT: 123" / "Return: 456", or blank before Check SAP finds it. */
  sapDocument: string;
  /** SAP document date, YYYY-MM-DD, or blank. */
  sapDocDate: string;
}

interface PulloutDates {
  createdAt: Date;
  updatedAt: Date;
}

/**
 * The date a pull-out is listed under: requested while it waits for the Team Lead, then the day
 * it was approved, sent, pulled out or cancelled, from its history. A pull-out without that
 * history entry (older data) falls back to its last update.
 */
export function pulloutStatusDate(
  group: PulloutReportStatusGroup,
  pullout: PulloutDates,
  historyDate: Date | undefined,
): Date {
  if (PULLOUT_REPORT_GROUP_DATE_ACTIONS[group].length === 0) return pullout.createdAt;
  return historyDate ?? pullout.updatedAt;
}

function unitWhere(filters: PulloutReportFilters): Prisma.BranchPulloutLineWhereInput | null {
  const where: Prisma.BranchPulloutLineWhereInput = {};
  if (filters.conditions && filters.conditions.length > 0) {
    where.priorStatusCode = { code: { in: [...filters.conditions] } };
  }
  if (filters.reasonCodeIds && filters.reasonCodeIds.length > 0) {
    where.reasonCodeId = { in: [...filters.reasonCodeIds] };
  }
  if (filters.sapStatus) where.sapDocType = filters.sapStatus === "IN_SAP" ? { not: null } : null;
  return Object.keys(where).length > 0 ? where : null;
}

/** Newest history date per pull-out, for the actions that date its current group. */
async function latestHistoryDates(
  tenantId: string,
  pullouts: readonly { id: string; group: PulloutReportStatusGroup }[],
): Promise<Map<string, Date>> {
  const dated = pullouts.filter(({ group }) => PULLOUT_REPORT_GROUP_DATE_ACTIONS[group].length > 0);
  if (dated.length === 0) return new Map();
  const groupById = new Map(dated.map(({ id, group }) => [id, group]));
  const actions = [...new Set(dated.flatMap(({ group }) => PULLOUT_REPORT_GROUP_DATE_ACTIONS[group]))];
  const entries = await prisma.auditLog.findMany({
    where: { tenantId, entityType: ENTITY_TYPE, entityId: { in: [...groupById.keys()] }, action: { in: actions } },
    select: { entityId: true, action: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  const latest = new Map<string, Date>();
  for (const entry of entries) {
    const group = entry.entityId ? groupById.get(entry.entityId) : undefined;
    if (!entry.entityId || !group || latest.has(entry.entityId)) continue;
    if (PULLOUT_REPORT_GROUP_DATE_ACTIONS[group].includes(entry.action)) latest.set(entry.entityId, entry.createdAt);
  }
  return latest;
}

/**
 * Narrows the database read to pull-outs that can fall in the window: requested in it, a dating
 * history entry in it, or (older data without one) updated in it. `pulloutStatusDate` decides.
 */
async function candidateWhere(
  tenantId: string,
  filters: PulloutReportFilters,
  window: Prisma.DateTimeFilter,
): Promise<Prisma.BranchPulloutWhereInput[]> {
  const byRequest = filters.statusGroups.filter((group) => PULLOUT_REPORT_GROUP_DATE_ACTIONS[group].length === 0);
  const byHistory = filters.statusGroups.filter((group) => PULLOUT_REPORT_GROUP_DATE_ACTIONS[group].length > 0);
  const codes = (groups: readonly PulloutReportStatusGroup[]) => groups.flatMap((group) => PULLOUT_REPORT_GROUP_CODES[group]);

  const where: Prisma.BranchPulloutWhereInput[] = [];
  if (byRequest.length > 0) where.push({ statusCode: { code: { in: codes(byRequest) } }, createdAt: window });
  if (byHistory.length > 0) {
    const entries = await prisma.auditLog.findMany({
      where: {
        tenantId,
        entityType: ENTITY_TYPE,
        action: { in: byHistory.flatMap((group) => PULLOUT_REPORT_GROUP_DATE_ACTIONS[group]) },
        createdAt: window,
      },
      select: { entityId: true },
    });
    const ids = [...new Set(entries.flatMap((entry) => entry.entityId ?? []))];
    const historyCodes = { statusCode: { code: { in: codes(byHistory) } } };
    if (ids.length > 0) where.push({ ...historyCodes, id: { in: ids } });
    where.push({ ...historyCodes, updatedAt: window });
  }
  return where;
}

function joinedNames(names: readonly (string | null | undefined)[]): string {
  return names.filter((name): name is string => Boolean(name?.trim())).join(", ");
}

function pulloutLabel(parts: {
  pulloutNo: string;
  branch: string;
  status: string;
  statusDate: string;
  waybillNo: string;
  courier: string;
  unitCount: number;
}): string {
  return [
    parts.pulloutNo,
    parts.branch,
    parts.status,
    parts.statusDate,
    parts.waybillNo ? `Waybill ${parts.waybillNo}` : null,
    parts.courier ? `Courier ${parts.courier}` : null,
    `${parts.unitCount} ${parts.unitCount === 1 ? "unit" : "units"}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export const pulloutReportService = {
  /** Branch pull-outs by status date, oldest first, one row per unit; the Stimulsoft dataset reads these. */
  async listRows(tenantId: string, filters: PulloutReportFilters): Promise<PulloutReportRow[]> {
    if (filters.statusGroups.length === 0 || (filters.branchIds && filters.branchIds.length === 0)) return [];
    const window = { gte: filters.from, lte: filters.to };
    const candidates = await candidateWhere(tenantId, filters, window);
    if (candidates.length === 0) return [];
    const units = unitWhere(filters);

    const pullouts = await prisma.branchPullout.findMany({
      where: {
        tenantId,
        OR: candidates,
        ...(filters.branchIds ? { branchId: { in: filters.branchIds } } : {}),
        ...(units ? { lines: { some: units } } : {}),
      },
      select: {
        id: true,
        pulloutNo: true,
        createdAt: true,
        updatedAt: true,
        waybillNo: true,
        courierName: true,
        scheduledAt: true,
        actualScheduledDate: true,
        statusCode: { select: { code: true, name: true } },
        branch: { select: { name: true } },
        createdBy: { select: { name: true, email: true } },
        _count: { select: { lines: true } },
        lines: {
          ...(units ? { where: units } : {}),
          select: {
            remarks: true,
            sapDocType: true,
            sapDocNum: true,
            sapDocDate: true,
            priorStatusCode: { select: { code: true } },
            reasonCode: { select: { name: true } },
            problemDescriptions: {
              select: { problemDescription: { select: { name: true } } },
              orderBy: { problemDescription: { name: "asc" } },
            },
            classifications: {
              select: { pulloutClassification: { select: { name: true } } },
              orderBy: { pulloutClassification: { name: "asc" } },
            },
            packingConditions: {
              select: { unitPackingCondition: { select: { name: true } } },
              orderBy: { unitPackingCondition: { name: "asc" } },
            },
            accessoryCompletenesses: {
              select: { accessoryCompleteness: { select: { name: true } } },
              orderBy: { accessoryCompleteness: { name: "asc" } },
            },
            serialNumber: {
              select: { serialNo: true, model: { select: { skuCode: true, name: true } } },
            },
          },
          orderBy: { serialNumber: { serialNo: "asc" } },
        },
      },
    });

    const grouped = pullouts.flatMap((pullout) => {
      const group = pulloutReportGroup(pullout.statusCode.code);
      return group && filters.statusGroups.includes(group) ? [{ pullout, group }] : [];
    });
    const historyDates = await latestHistoryDates(
      tenantId,
      grouped.map(({ pullout, group }) => ({ id: pullout.id, group })),
    );

    const listed = grouped
      .map(({ pullout, group }) => ({
        pullout,
        statusDate: pulloutStatusDate(group, pullout, historyDates.get(pullout.id)),
      }))
      .filter(({ statusDate }) => statusDate >= filters.from && statusDate <= filters.to)
      .sort(
        (a, b) =>
          a.statusDate.getTime() - b.statusDate.getTime() || a.pullout.pulloutNo.localeCompare(b.pullout.pulloutNo),
      );

    return listed.flatMap(({ pullout, statusDate }) => {
      const dated = manilaDateTime(statusDate);
      const header = {
        date: dated.date,
        statusDate: dated.dateTime,
        pulloutNo: pullout.pulloutNo,
        branch: pullout.branch.name,
        status: pullout.statusCode.name?.trim() || pullout.statusCode.code,
        createdAt: manilaDateTime(pullout.createdAt).dateTime,
        createdBy: pullout.createdBy?.name?.trim() || pullout.createdBy?.email || "",
        waybillNo: pullout.waybillNo?.trim() ?? "",
        courier: pullout.courierName?.trim() ?? "",
        scheduledAt: pullout.scheduledAt ? manilaDateTime(pullout.scheduledAt).dateTime : "",
        // Stored as a calendar date at UTC midnight.
        actualPulloutDate: pullout.actualScheduledDate?.toISOString().slice(0, 10) ?? "",
        unitCount: pullout._count.lines,
      };
      const label = pulloutLabel(header);
      return pullout.lines.map((line) => ({
        ...header,
        pulloutLabel: label,
        serialNo: line.serialNumber.serialNo,
        skuCode: line.serialNumber.model?.skuCode ?? "",
        model: line.serialNumber.model?.name ?? "",
        condition: line.priorStatusCode?.code ?? "",
        reason: line.reasonCode?.name ?? "",
        problemDescription: joinedNames(line.problemDescriptions.map((row) => row.problemDescription.name)),
        classification: joinedNames(line.classifications.map((row) => row.pulloutClassification.name)),
        packingCondition: joinedNames(line.packingConditions.map((row) => row.unitPackingCondition.name)),
        accessoryCompleteness: joinedNames(
          line.accessoryCompletenesses.map((row) => row.accessoryCompleteness.name),
        ),
        remarks: line.remarks?.trim() ?? "",
        sapDocument:
          line.sapDocType && line.sapDocNum != null ? formatPulloutSapDoc(line.sapDocType, line.sapDocNum) : "",
        // Stored as a calendar date at UTC midnight.
        sapDocDate: line.sapDocDate?.toISOString().slice(0, 10) ?? "",
      }));
    });
  },
};
