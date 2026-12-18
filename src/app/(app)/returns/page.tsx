import { redirect } from "next/navigation";

import { SalesReturnsTable } from "@/app/(app)/sales/_components/sales-returns-table";
import { ReturnsApprovalsPanel } from "@/app/(app)/returns/_components/returns-approvals-panel";
import { ReturnsPageTabs } from "@/app/(app)/returns/_components/returns-page-tabs";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { ModuleGuide } from "@/components/module-guide";
import { parseTablePageSize } from "@/components/data-table/table-page-size";
import { RETURNS_MODULE_GUIDE } from "@/content/module-guides/returns";
import { RETURNS_PAGE_TUTORIAL } from "@/content/page-tutorials/returns";
import { listSalesReturnsAction } from "@/features/sales/actions/sales.actions";
import { resolveSalesCapabilities } from "@/features/sales/constants/sales-permissions";
import {
  canAccessReturns,
  resolveAllowedReturnsTabs,
  resolveReturnsActiveTab,
  resolveReturnsCapabilities,
  type ReturnsPageTab,
} from "@/features/returns/constants/returns-permissions";
import { getReturnsKpisAction } from "@/features/returns/actions/returns.actions";
import { ReturnsKpisStrip } from "@/features/returns/components/returns-kpis";
import { listScReturnsAction } from "@/features/service-center-ops/actions/sc-returns.actions";
import { requireAuth } from "@/lib/auth/permissions";
import { pageMetadata } from "@/lib/shared/seo";
import { parseKpiStatusParam } from "@/lib/kpi-cards";

export const metadata = pageMetadata(
  "Returns / Replacement",
  "Track and finish customer returns for branch and service center sales.",
);

const APPROVAL_STATUSES = [
  "pending_cs",
  "pending_tl",
  "approved",
] as const;

interface ReturnsPageProps {
  searchParams: Promise<{
    tab?: string;
    page?: string;
    limit?: string;
    sort?: string;
    dir?: string;
    status?: string;
    q?: string;
  }>;
}

/** Returns tab href for a status KPI card. Keeps page size and sort; resets to page 1. */
function returnsStatusHref(
  tab: ReturnsPageTab,
  current: { limit?: string; sort?: string; dir?: string; q?: string },
  status: string | undefined,
): string {
  const params = new URLSearchParams({ tab });
  if (current.q?.trim()) params.set("q", current.q.trim());
  if (current.limit) params.set("limit", current.limit);
  if (current.sort) params.set("sort", current.sort);
  if (current.sort && current.dir) params.set("dir", current.dir);
  if (status) params.set("status", status);
  return `/returns?${params.toString()}`;
}

/** Old `?tab=service` links land on Branch, which now lists branch Service Returns too. */
function parseReturnsTab(value?: string): ReturnsPageTab {
  return value === "approvals" ? "approvals" : "branch";
}

export default async function ReturnsPage({ searchParams }: ReturnsPageProps) {
  const session = await requireAuth();
  if (!canAccessReturns(session.user.permissions)) {
    redirect("/dashboard?error=forbidden");
  }

  const returnsCapabilities = resolveReturnsCapabilities(
    session.user.permissions,
  );
  const salesCapabilities = resolveSalesCapabilities(session.user.permissions);
  const params = await searchParams;
  const requestedTab = parseReturnsTab(params.tab);
  const allowedTabs = resolveAllowedReturnsTabs(session.user.permissions);
  const activeTab = resolveReturnsActiveTab(
    session.user.permissions,
    requestedTab,
  );

  if (!activeTab) {
    redirect("/dashboard?error=forbidden");
  }

  if (activeTab !== requestedTab) {
    redirect(`/returns?tab=${activeTab}`);
  }

  const page = Number(params.page) || 1;
  const limit = parseTablePageSize(params.limit);
  const status = parseKpiStatusParam(params.status);
  // The Approvals tab only lists its own statuses; any other card value is ignored there.
  const approvalStatusIn = APPROVAL_STATUSES.some((code) => code === status)
    ? APPROVAL_STATUSES.filter((code) => code === status)
    : [...APPROVAL_STATUSES];
  const listInput = {
    page,
    limit,
    sort: params.sort,
    sortDir: params.dir,
    q: params.q,
  };

  const tableCaps = {
    canUpdateSaleHeader: salesCapabilities.canUpdateSaleHeader,
    canCreateSale: salesCapabilities.canCreateSale,
    canRequestReturn: returnsCapabilities.canRequestReturn,
    canEvaluateReturn: returnsCapabilities.canEvaluateReturn,
    canApproveReturn: returnsCapabilities.canApproveReturn,
    canCompleteReturn: returnsCapabilities.canCompleteReturn,
    canCancelReturn: returnsCapabilities.canCancelReturn,
  };

  const [branchResult, approvalsBranch, approvalsSc, returnsKpis] =
    await Promise.all([
      activeTab === "branch"
        ? listSalesReturnsAction({
            ...listInput,
            documentTypeScope: "all",
            status,
          })
        : Promise.resolve(null),
      activeTab === "approvals"
        ? listSalesReturnsAction({
            ...listInput,
            statusIn: approvalStatusIn,
          })
        : Promise.resolve(null),
      activeTab === "approvals"
        ? listScReturnsAction({
            page: 1,
            limit: 200,
            statusIn: approvalStatusIn,
          })
        : Promise.resolve(null),
      getReturnsKpisAction(),
    ]);

  const activeKpis =
    activeTab === "approvals" ? returnsKpis.approvals : returnsKpis.branch;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Returns / Replacement"
        sticky={false}
        tutorial={RETURNS_PAGE_TUTORIAL}
        description="Track customer returns on branch sales. Start a request from the sale’s View details. Dealer Initiated sales returns wait for Team Leader; other sales returns are approved when requested. Service Return and Service Replacement go to the service center picked on the branch sale, which finishes them in SC Returns and Replacement."
      />
      <ModuleGuide {...RETURNS_MODULE_GUIDE} />
      <ReturnsKpisStrip
        kpis={activeKpis}
        filter={{
          selected: status,
          hrefFor: (next) =>
            returnsStatusHref(
              activeTab,
              { limit: params.limit, sort: params.sort, dir: params.dir, q: params.q },
              next,
            ),
        }}
      />
      <ReturnsPageTabs
        activeTab={activeTab}
        allowedTabs={allowedTabs}
        branchContent={
          branchResult ? (
            <SalesReturnsTable
              result={branchResult}
              capabilities={tableCaps}
              initialSort={params.sort ?? ""}
              initialSortDir={params.dir ?? "desc"}
              listTab="branch"
              initialQuery={params.q ?? ""}
            />
          ) : null
        }
        approvalsContent={
          approvalsBranch && approvalsSc ? (
            <ReturnsApprovalsPanel
              branchResult={approvalsBranch}
              scItems={approvalsSc.items}
              returnsCapabilities={returnsCapabilities}
              salesCapabilities={salesCapabilities}
              initialSort={params.sort ?? ""}
              initialSortDir={params.dir ?? "desc"}
              initialQuery={params.q ?? ""}
            />
          ) : null
        }
      />
    </div>
  );
}
