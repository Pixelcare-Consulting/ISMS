import {
  getInventoryKpisAction,
  getInventorySeriesSummaryAction,
  listInventoryAction,
  listInventoryGroupsAction,
} from "@/features/inventory/actions/inventory.actions";
import { InventoryListRefreshProvider } from "@/features/inventory/components/inventory-list-refresh";
import { InventoryApprovalBranchIdsProvider } from "@/features/inventory/components/inventory-unit-status-cell";
import { InventoryKpisStrip } from "@/features/inventory/components/inventory-kpis";
import { CHANGE_TO_STOCK_PERMISSION } from "@/features/inventory/lib/change-to-stock";
import { defectApprovalBranchIds } from "@/features/inventory/lib/defect-approver";
import { InventorySeriesSummaryPanel } from "@/features/inventory/components/inventory-series-summary";
import {
  STOCK_UNITS_DEFAULT_SORT,
  STOCK_UNITS_DEFAULT_SORT_DIR,
} from "@/features/inventory/constants/stock-units-sort";
import {
  isGroupedStockUnitsView,
  parseStockUnitsView,
} from "@/features/inventory/constants/stock-units-view";
import { parseTablePageSize } from "@/components/data-table/table-page-size";
import { ModuleGuide } from "@/components/module-guide";
import { INVENTORY_MODULE_GUIDE } from "@/content/module-guides/inventory";
import { canSyncFromSap } from "@/features/sap/constants/sap-permissions";
import { getUserBranchIds } from "@/lib/aor/scope";
import { hasPermission, requirePermission } from "@/lib/auth/permissions";
import { InventoryGroupedTable } from "@/app/(app)/inventory/_components/inventory-grouped-table";
import { InventoryTable } from "@/app/(app)/inventory/_components/inventory-table";
import { buildStockUnitsHref } from "@/app/(app)/inventory/_components/stock-units-url";
import { parseKpiStatusParam, type StatusKpiFilter } from "@/lib/kpi-cards";

interface InventoryPageProps {
  searchParams: Promise<{
    view?: string;
    page?: string;
    limit?: string;
    branch?: string;
    sku?: string;
    offPlanogram?: string;
    sort?: string;
    dir?: string;
    q?: string;
    status?: string;
  }>;
}

export default async function InventoryPage({ searchParams }: InventoryPageProps) {
  const session = await requirePermission("inventory.view");
  const canChangeToStock = hasPermission(session.user.permissions, CHANGE_TO_STOCK_PERMISSION);
  const params = await searchParams;
  const view = parseStockUnitsView(params.view);
  const page = Number(params.page) || 1;
  const limit = parseTablePageSize(params.limit);
  const offPlanogram = params.offPlanogram === "1";
  const sort = params.sort ?? STOCK_UNITS_DEFAULT_SORT;
  const sortDir = params.dir ?? STOCK_UNITS_DEFAULT_SORT_DIR;
  const searchQuery = params.q?.trim() ?? "";
  const status = parseKpiStatusParam(params.status);

  const summaryFilters = {
    branchId: params.branch,
    sku: params.sku,
    offPlanogram,
    status,
  };
  const kpiFilter: StatusKpiFilter = {
    selected: status,
    hrefFor: (next) =>
      buildStockUnitsHref({
        view,
        limit,
        offPlanogram,
        sort,
        sortDir,
        q: searchQuery,
        filters: { branch: params.branch, sku: params.sku, status: next },
      }),
  };

  const canSync = canSyncFromSap(session.user.permissions);
  const [approvalBranchIds, scopeBranchIds] = await Promise.all([
    defectApprovalBranchIds(session.user.tenantId, session.user.id, session.user.permissions),
    getUserBranchIds(session.user.tenantId, session.user.id),
  ]);
  // One branch in scope: the Branch column says nothing.
  const hideBranch = scopeBranchIds?.length === 1;

  const [seriesSummary, kpis] = await Promise.all([
    getInventorySeriesSummaryAction(summaryFilters),
    getInventoryKpisAction(),
  ]);

  if (view === "all") {
    const listFilters = {
      page,
      limit,
      branchId: params.branch,
      sku: params.sku,
      offPlanogram,
      sort,
      sortDir,
      status,
    };
    const result = await listInventoryAction(listFilters);

    return (
      <div className="space-y-4">
        <ModuleGuide
          title={INVENTORY_MODULE_GUIDE.title}
          description={INVENTORY_MODULE_GUIDE.description}
          storageKey={INVENTORY_MODULE_GUIDE.storageKey}
          defaultOpen
        >
          <InventoryKpisStrip kpis={kpis} filter={kpiFilter} />
        </ModuleGuide>
        <InventorySeriesSummaryPanel summary={seriesSummary} />
        <InventoryApprovalBranchIdsProvider
          approvalBranchIds={approvalBranchIds}
          canChangeToStock={canChangeToStock}
        >
          <InventoryListRefreshProvider>
            <InventoryTable
              result={result}
              initialOffPlanogram={offPlanogram}
              initialSort={sort}
              initialSortDir={sortDir}
              hideBranch={hideBranch}
              canSync={canSync}
            />
          </InventoryListRefreshProvider>
        </InventoryApprovalBranchIdsProvider>
      </div>
    );
  }

  const groupBy = isGroupedStockUnitsView(view) ? view : "by-branch";
  const groupResult = await listInventoryGroupsAction({
    groupBy,
    all: true,
    branchId: params.branch,
    sku: params.sku,
    offPlanogram,
    status,
  });

  return (
    <div className="space-y-4">
      <ModuleGuide
        title={INVENTORY_MODULE_GUIDE.title}
        description={INVENTORY_MODULE_GUIDE.description}
        storageKey={INVENTORY_MODULE_GUIDE.storageKey}
        defaultOpen
      >
        <InventoryKpisStrip kpis={kpis} filter={kpiFilter} />
      </ModuleGuide>
      <InventorySeriesSummaryPanel summary={seriesSummary} />
      <InventoryApprovalBranchIdsProvider
        approvalBranchIds={approvalBranchIds}
        canChangeToStock={canChangeToStock}
      >
        <InventoryListRefreshProvider>
          <InventoryGroupedTable
            key={[
              groupBy,
              params.branch ?? "",
              params.sku ?? "",
              offPlanogram ? "1" : "0",
              status ?? "",
            ].join(":")}
            groupBy={groupBy}
            result={groupResult}
            initialOffPlanogram={offPlanogram}
            initialSearch={searchQuery}
            hideBranch={hideBranch}
            canSync={canSync}
          />
        </InventoryListRefreshProvider>
      </InventoryApprovalBranchIdsProvider>
    </div>
  );
}
