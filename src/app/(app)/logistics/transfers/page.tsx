import { notFound, redirect } from "next/navigation";

import { DeliveryTransfersPanel } from "@/app/(app)/logistics/_components/delivery-transfers-panel";
import { TransfersPageTabs } from "@/app/(app)/logistics/_components/transfers-page-tabs";
import { TransfersPanel } from "@/app/(app)/logistics/_components/transfers-panel";
import {
  LOGISTICS_TRANSFERS_PATH,
  buildLogisticsPageHref,
} from "@/app/(app)/logistics/_components/logistics-paths";
import { parseKpiStatusParam } from "@/lib/kpi-cards";

import { SectionPageLead } from "@/components/navigation/section-page-lead";
import { parseTablePageSize } from "@/components/data-table/table-page-size";
import { TransferKpisStrip } from "@/features/logistics/components/transfer-kpis";
import { loadWorkflowCatalog } from "@/features/logistics/constants/workflow-catalog";
import {
  getTransferKpisAction,
  listDeliveryTransfersAction,
  listTransfersAction,
} from "@/features/logistics/actions/logistics.actions";
import {
  TRANSFERS_PAGE_PERMISSIONS,
  resolveLogisticsCapabilities,
} from "@/features/logistics/constants/logistics-permissions";
import {
  TRANSFERS_LIST_PATH,
  VISIBLE_TRANSFERS_PAGE_TABS,
  parseTransfersPageTab,
  transfersListHref,
  type TransfersPageTab,
} from "@/features/logistics/constants/transfers-page-tabs";
import { isBranchScopeUnrestricted } from "@/features/logistics/services/logistics-posting-access";
import { getUserBranchIds } from "@/lib/aor/scope";
import { hasPermission, requireAnyPermission } from "@/lib/auth/permissions";

interface TransfersPageProps {
  searchParams: Promise<{
    tab?: string;
    page?: string;
    limit?: string;
    sort?: string;
    dir?: string;
    q?: string;
    status?: string;
  }>;
}

function canViewBranchTransfers(permissions: string[] | undefined): boolean {
  return TRANSFERS_PAGE_PERMISSIONS.some((slug) => hasPermission(permissions, slug));
}

function visibleTabs(permissions: string[] | undefined): readonly TransfersPageTab[] {
  const allowed: readonly TransfersPageTab[] = canViewBranchTransfers(permissions)
    ? VISIBLE_TRANSFERS_PAGE_TABS
    : ["unit"];
  return allowed.filter((tab) => VISIBLE_TRANSFERS_PAGE_TABS.includes(tab));
}

export default async function TransfersPage({ searchParams }: TransfersPageProps) {
  const session = await requireAnyPermission([...TRANSFERS_PAGE_PERMISSIONS]);
  const params = await searchParams;
  const page = Number(params.page) || 1;
  const limit = parseTablePageSize(params.limit);
  const status = parseKpiStatusParam(params.status);
  const tabs = visibleTabs(session.user.permissions);
  // Someone who could only see the (now hidden) Unit transfers tab has nothing here.
  if (tabs.length === 0) notFound();
  const requestedTab = parseTransfersPageTab(params.tab);
  const activeTab: TransfersPageTab = tabs.includes(requestedTab) ? requestedTab : tabs[0];

  if (activeTab === "unit" && params.tab !== "unit") {
    redirect(transfersListHref("unit", page, limit));
  }
  if (activeTab === "transfers" && params.tab && params.tab !== "transfers") {
    redirect(transfersListHref("transfers", page, limit));
  }

  const capabilities = resolveLogisticsCapabilities(session.user.permissions);
  const unrestricted = isBranchScopeUnrestricted(session.user.permissions);
  const [transfers, kpis, branchScope, unitTransfers, workflowStatuses] = await Promise.all([
    activeTab === "transfers"
      ? listTransfersAction({
          page,
          limit,
          sort: params.sort,
          sortDir: params.dir,
          q: params.q,
          status,
        })
      : Promise.resolve(null),
    activeTab === "transfers" ? getTransferKpisAction() : Promise.resolve(null),
    activeTab === "transfers" && !unrestricted
      ? getUserBranchIds(session.user.tenantId, session.user.id)
      : Promise.resolve(null),
    activeTab === "unit"
      ? listDeliveryTransfersAction({ page, limit })
      : Promise.resolve(null),
    loadWorkflowCatalog(session.user.tenantId, "transfer_workflow"),
  ]);
  const currentUserName = session.user.name?.trim() || session.user.email || "";

  return (
    <div className="space-y-4">
      <TransfersPageTabs
        activeTab={activeTab}
        basePath={TRANSFERS_LIST_PATH}
        tabs={tabs}
        transfersContent={
          transfers && kpis ? (
            <div className="space-y-4">
              <SectionPageLead>
                Request a transfer, approve it, send it, then receive the units that arrived.
              </SectionPageLead>
              <TransferKpisStrip
                kpis={kpis}
                filter={{
                  selected: status,
                  hrefFor: (next) =>
                    buildLogisticsPageHref(
                      LOGISTICS_TRANSFERS_PATH,
                      1,
                      limit,
                      params.sort,
                      params.sort ? params.dir : undefined,
                      params.q,
                      next,
                    ),
                }}
              />
              <TransfersPanel
                transfers={transfers}
                capabilities={capabilities}
                branchScope={unrestricted ? null : branchScope}
                currentUserName={currentUserName}
                workflowStatuses={workflowStatuses}
                initialSort={params.sort ?? ""}
                initialSortDir={params.dir ?? "desc"}
                initialQuery={params.q ?? ""}
              />
            </div>
          ) : null
        }
        unitContent={
          unitTransfers ? (
            <div className="space-y-4">
              <SectionPageLead>
                Units a branch did not accept from a delivery go on a unit transfer. Approve or delete each line, release it, then accept each unit where it arrives.
              </SectionPageLead>
              <DeliveryTransfersPanel
                transfers={unitTransfers}
                workflowStatuses={workflowStatuses}
              />
            </div>
          ) : null
        }
      />
    </div>
  );
}
