import {
  DII_ORG_COLUMN_HEADERS,
  REPORT_ORG_COLUMN_HEADERS,
} from "@/features/reports/constants/report-headers";
import { prisma } from "@/lib/database/client";

export { DII_ORG_COLUMN_HEADERS, REPORT_ORG_COLUMN_HEADERS };

/** Role slugs read from users already assigned to the branch. Do not seed a role. */
export const REPORT_ORG_ASSIGNEE_ROLES = ["ae", "tl", "spa", "asm"] as const;

export type ReportOrgAssigneeRole = (typeof REPORT_ORG_ASSIGNEE_ROLES)[number];

export type ReportOrgHeaderStyle = "default" | "dii";

/**
 * One branch's workbook org columns.
 * `area` is the dealer's Area, not the branch's Area and not the branch area.
 * `modeOfPayment` is the dealer's mode of payment. An order-level override
 * stays in the processed-orders export.
 */
export type ReportOrgColumns = {
  dealerName: string;
  dealerType: string;
  modeOfPayment: string;
  area: string;
  dealerArea: string;
  branchArea: string;
  region: string;
  province: string;
  branchStatus: string;
  asm: string;
  ae: string;
  tl: string;
  spa: string;
};

/** One person on a branch, with the role slugs they hold. */
export type ReportOrgAssignee = {
  userId: string;
  /** Display name. Use the email when the user name is blank. */
  name: string;
  roleSlugs: readonly string[];
};

/** Several people in one cell, in name order. */
export const REPORT_ORG_NAME_SEPARATOR = ", ";

const BRANCH_LOOKUP_CHUNK = 500;

const branchSelect = {
  id: true,
  branchArea: { select: { name: true } },
  region: { select: { name: true } },
  province: { select: { name: true } },
  branchStatusType: { select: { name: true } },
  dealer: {
    select: {
      name: true,
      area: { select: { name: true } },
      dealerArea: { select: { name: true } },
      dealerType: { select: { name: true } },
      modeOfPayment: { select: { name: true } },
    },
  },
} as const;

type BranchOrgRow = {
  id: string;
  branchArea: { name: string } | null;
  region: { name: string } | null;
  province: { name: string } | null;
  branchStatusType: { name: string } | null;
  dealer: {
    name: string;
    area: { name: string } | null;
    dealerArea: { name: string } | null;
    dealerType: { name: string } | null;
    modeOfPayment: { name: string } | null;
  } | null;
};

export function emptyReportOrgColumns(): ReportOrgColumns {
  return {
    dealerName: "",
    dealerType: "",
    modeOfPayment: "",
    area: "",
    dealerArea: "",
    branchArea: "",
    region: "",
    province: "",
    branchStatus: "",
    asm: "",
    ae: "",
    tl: "",
    spa: "",
  };
}

function normalizeRoleSlug(slug: string): string {
  return slug.trim().toLowerCase();
}

function namesForRole(
  people: readonly { userId: string; name: string; roleSlugs: ReadonlySet<string> }[],
  role: ReportOrgAssigneeRole,
): string {
  return people
    .filter((person) => person.name.length > 0 && person.roleSlugs.has(role))
    .sort((a, b) => {
      const byName = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
      if (byName !== 0) return byName;
      return a.userId.localeCompare(b.userId);
    })
    .map((person) => person.name)
    .join(REPORT_ORG_NAME_SEPARATOR);
}

/**
 * AE, TL, and SPA are the people on the branch with that role slug.
 * ASM is filled only when someone on the branch has slug `asm`; otherwise blank.
 * The same person is listed once per column. Two people are joined with a comma.
 */
export function groupBranchAssignees(
  people: readonly ReportOrgAssignee[],
): Pick<ReportOrgColumns, ReportOrgAssigneeRole> {
  const byUser = new Map<string, { userId: string; name: string; roleSlugs: Set<string> }>();

  for (const person of people) {
    const name = person.name.trim();
    const slugs = person.roleSlugs
      .map(normalizeRoleSlug)
      .filter((slug) => slug.length > 0);
    const current = byUser.get(person.userId);
    if (!current) {
      byUser.set(person.userId, { userId: person.userId, name, roleSlugs: new Set(slugs) });
      continue;
    }
    if (current.name.length === 0 && name.length > 0) current.name = name;
    for (const slug of slugs) current.roleSlugs.add(slug);
  }

  const merged = [...byUser.values()];
  return {
    ae: namesForRole(merged, "ae"),
    tl: namesForRole(merged, "tl"),
    spa: namesForRole(merged, "spa"),
    asm: namesForRole(merged, "asm"),
  };
}

export function reportOrgHeaders(style: ReportOrgHeaderStyle = "default"): readonly string[] {
  switch (style) {
    case "default":
      return REPORT_ORG_COLUMN_HEADERS;
    case "dii":
      return DII_ORG_COLUMN_HEADERS;
    default: {
      const unreachable: never = style;
      return unreachable;
    }
  }
}

/** Cells in {@link reportOrgHeaders} order. DII drops ASM; the status value is unchanged. */
export function reportOrgCells(
  columns: ReportOrgColumns,
  style: ReportOrgHeaderStyle = "default",
): string[] {
  switch (style) {
    case "default":
      return [
        columns.dealerType,
        columns.modeOfPayment,
        columns.area,
        columns.dealerArea,
        columns.branchArea,
        columns.region,
        columns.province,
        columns.asm,
        columns.ae,
        columns.tl,
        columns.spa,
        columns.branchStatus,
      ];
    case "dii":
      return [
        columns.dealerType,
        columns.modeOfPayment,
        columns.area,
        columns.dealerArea,
        columns.branchArea,
        columns.region,
        columns.province,
        columns.ae,
        columns.tl,
        columns.spa,
        columns.branchStatus,
      ];
    default: {
      const unreachable: never = style;
      return unreachable;
    }
  }
}

function assigneeName(name: string, email: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed : email.trim();
}

function columnsFromBranch(
  branch: BranchOrgRow,
  people: readonly ReportOrgAssignee[],
): ReportOrgColumns {
  const roles = groupBranchAssignees(people);
  const dealer = branch.dealer;
  return {
    dealerName: dealer?.name ?? "",
    dealerType: dealer?.dealerType?.name ?? "",
    modeOfPayment: dealer?.modeOfPayment?.name ?? "",
    area: dealer?.area?.name ?? "",
    dealerArea: dealer?.dealerArea?.name ?? "",
    branchArea: branch.branchArea?.name ?? "",
    region: branch.region?.name ?? "",
    province: branch.province?.name ?? "",
    branchStatus: branch.branchStatusType?.name ?? "",
    asm: roles.asm,
    ae: roles.ae,
    tl: roles.tl,
    spa: roles.spa,
  };
}

function uniqueIds(ids: readonly string[]): string[] {
  return [...new Set(ids.filter((id) => id.length > 0))];
}

/**
 * Org columns for one export. Call once per file with the branches in scope.
 * Every requested branch id is in the map; an unknown id is a blank record.
 * Area of responsibility rows are active assignments only.
 */
export async function loadReportOrgColumns(
  tenantId: string,
  branchIds: readonly string[],
): Promise<Map<string, ReportOrgColumns>> {
  const ids = uniqueIds(branchIds);
  const columns = new Map<string, ReportOrgColumns>();
  for (const id of ids) columns.set(id, emptyReportOrgColumns());
  if (ids.length === 0) return columns;

  for (let offset = 0; offset < ids.length; offset += BRANCH_LOOKUP_CHUNK) {
    const chunk = ids.slice(offset, offset + BRANCH_LOOKUP_CHUNK);
    const [branches, assignments] = await Promise.all([
      prisma.branch.findMany({
        where: { tenantId, id: { in: chunk } },
        select: branchSelect,
      }),
      prisma.aor.findMany({
        where: {
          tenantId,
          branchId: { in: chunk },
          status: "active",
          user: { deletedAt: null },
        },
        select: {
          branchId: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              userRoles: {
                select: { role: { select: { slug: true, deletedAt: true } } },
              },
            },
          },
        },
      }),
    ]);

    const peopleByBranch = new Map<string, ReportOrgAssignee[]>();
    for (const assignment of assignments) {
      if (!assignment.branchId) continue;
      const roleSlugs = assignment.user.userRoles
        .filter((membership) => membership.role.deletedAt == null)
        .map((membership) => membership.role.slug);
      const people = peopleByBranch.get(assignment.branchId) ?? [];
      people.push({
        userId: assignment.user.id,
        name: assigneeName(assignment.user.name, assignment.user.email),
        roleSlugs,
      });
      peopleByBranch.set(assignment.branchId, people);
    }

    for (const branch of branches) {
      columns.set(branch.id, columnsFromBranch(branch, peopleByBranch.get(branch.id) ?? []));
    }
  }

  return columns;
}
