import { listBranchesAction } from "@/features/branches/actions/branch.actions";
import { canSyncFromSap } from "@/features/sap/constants/sap-permissions";
import { requirePermission } from "@/lib/auth/permissions";
import { BRANCHES_PAGE_TUTORIAL } from "@/content/page-tutorials/branches";
import { PageHeader } from "@/app/(app)/_components/page-header";
import {
  BRANCH_KPI_FILTERS,
  BranchesKpisStrip,
  matchesBranchKpiFilter,
} from "@/app/(app)/settings/branches/_components/branches-kpis";
import { parseKpiCardFilter } from "@/lib/kpi-cards";
import { BranchesTable } from "@/app/(app)/settings/branches/_components/branches-table";

interface SettingsBranchesPageProps {
  searchParams: Promise<{ status?: string }>;
}

export default async function SettingsBranchesPage({ searchParams }: SettingsBranchesPageProps) {
  const session = await requirePermission("branches.manage");
  const [branches, params] = await Promise.all([listBranchesAction(), searchParams]);
  const filter = parseKpiCardFilter(params.status, BRANCH_KPI_FILTERS);
  const visibleBranches = filter
    ? branches.filter((branch) => matchesBranchKpiFilter(branch, filter))
    : branches;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Branches"
        tutorial={BRANCHES_PAGE_TUTORIAL}
        description="Manage dealer branch locations, SAP codes, and delivery areas."
        sticky={false}
      />
      <BranchesKpisStrip rows={branches} selected={filter} />
      <BranchesTable
        branches={visibleBranches}
        canSync={canSyncFromSap(session.user.permissions)}
      />
    </div>
  );
}
