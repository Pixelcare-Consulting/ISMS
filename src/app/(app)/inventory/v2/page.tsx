import type { ReactNode } from "react";

import { BranchInventoryAllBranchesScreen } from "@/app/(app)/inventory/v2/_components/all-branches-screen";
import { BranchInventorySerialScreen } from "@/app/(app)/inventory/v2/_components/serial-list-screen";
import { BRANCH_INVENTORY_V2_PAGE_SIZE } from "@/app/(app)/inventory/v2/links";
import { parseTablePageSize } from "@/components/data-table/table-page-size";
import {
  getBranchInventoryUnreadAction,
  getBranchInventoryV2CardAmountsAction,
  getBranchInventoryV2StatusAmountsAction,
  getInventoryKpisAction,
  getInventorySeriesSummaryAction,
  listBranchInventorySeriesOptionsAction,
  listInventoryAction,
  listInventoryGroupsAction,
  listInventoryStatusOptionsAction,
  listUnreadBranchInventoryIdsAction,
  type BranchInventorySeriesOption,
  type InventoryGroupBranchItemDto,
  type InventoryGroupModelItemDto,
  type InventoryStatusOption,
} from "@/features/inventory/actions/inventory.actions";
import { InventorySeriesSummaryPanel } from "@/features/inventory/components/inventory-series-summary";
import { CHANGE_TO_STOCK_PERMISSION } from "@/features/inventory/lib/change-to-stock";
import { defectApprovalBranchIds } from "@/features/inventory/lib/defect-approver";
import type {
  BranchInventoryV2CardAmounts,
  BranchInventoryV2StatusAmounts,
} from "@/features/inventory/services/inventory.service";
import {
  branchInventoryUnitTotal,
  isBranchInventoryV2HiddenStatus,
  omitBranchInventoryV2HiddenStatusCounts,
} from "@/features/inventory/utils/branch-inventory-v2";
import { hasPermission, requirePermission } from "@/lib/auth/permissions";
import type { PaginatedResult } from "@/lib/shared/pagination";

interface BranchInventoryV2PageProps {
  searchParams: Promise<{
    view?: string;
    branch?: string;
    q?: string;
    status?: string;
    page?: string;
    limit?: string;
    offPlanogram?: string;
    sku?: string;
    series?: string;
  }>;
}

type V2Screen = { kind: "all" } | { kind: "branch"; branchId: string };

function resolveV2Screen(params: { view?: string; branch?: string }): V2Screen {
  const branchId = params.branch?.trim();
  if (branchId) return { kind: "branch", branchId };
  return { kind: "all" };
}

function branchGroups(
  result: PaginatedResult<InventoryGroupBranchItemDto | InventoryGroupModelItemDto>,
): InventoryGroupBranchItemDto[] {
  return result.items.filter(
    (item): item is InventoryGroupBranchItemDto => "branch" in item,
  );
}

/** Every SKU that still has units at this branch after Sold and Official Sold are hidden. */
function modelOptionsForBranch(
  groups: PaginatedResult<InventoryGroupBranchItemDto | InventoryGroupModelItemDto>,
): { sku: string; name: string }[] {
  const bySku = new Map<string, string>();
  for (const item of groups.items) {
    if (!("model" in item)) continue;
    const visibleUnits = branchInventoryUnitTotal(
      omitBranchInventoryV2HiddenStatusCounts(item.counts),
    );
    if (visibleUnits <= 0) continue;
    if (!bySku.has(item.model.sku)) {
      bySku.set(item.model.sku, item.model.name);
    }
  }
  return [...bySku.entries()]
    .map(([sku, name]) => ({ sku, name }))
    .sort((a, b) => a.sku.localeCompare(b.sku, undefined, { sensitivity: "base" }));
}

/**
 * Statuses that actually have units at this branch. The serial page is not the source:
 * a filtered page would hide the rest of the menu.
 */
function statusOptionsForBranch(
  options: InventoryStatusOption[],
  branch: InventoryGroupBranchItemDto | null,
  selectedStatusId?: string,
) {
  const visibleOptions = options.filter(
    (option) => !isBranchInventoryV2HiddenStatus(option.code),
  );
  if (!branch) return visibleOptions;
  const present = new Set<string>();
  for (const status of branch.counts.statuses) {
    if (status.count > 0 && !isBranchInventoryV2HiddenStatus(status.code)) {
      present.add(status.code);
    }
  }
  for (const [code, count] of Object.entries(branch.counts.statusCounts)) {
    if (count > 0 && !isBranchInventoryV2HiddenStatus(code)) present.add(code);
  }
  if (branch.counts.notStockedIn > 0) present.add("STK");
  if (present.size === 0) return visibleOptions;
  const filtered = visibleOptions.filter(
    (option) => present.has(option.code) || option.id === selectedStatusId,
  );
  return filtered.length > 0 ? filtered : visibleOptions;
}

function withoutSoldBranchRows(
  rows: InventoryGroupBranchItemDto[],
): InventoryGroupBranchItemDto[] {
  return rows.map((row) => ({
    ...row,
    counts: omitBranchInventoryV2HiddenStatusCounts(row.counts),
  }));
}

/** Branch still has a name, but this series has no units there. */
function branchWithNoSeriesUnits(
  identity: InventoryGroupBranchItemDto,
): InventoryGroupBranchItemDto {
  return {
    branch: identity.branch,
    counts: {
      total: 0,
      available: 0,
      defective: 0,
      reserved: 0,
      pendingInspection: 0,
      notStockedIn: 0,
      statusCounts: {},
      statuses: identity.counts.statuses.map((status) => ({ ...status, count: 0 })),
    },
  };
}

export default async function BranchInventoryV2Page({
  searchParams,
}: BranchInventoryV2PageProps) {
  const session = await requirePermission("inventory.view");
  const canChangeToStock = hasPermission(session.user.permissions, CHANGE_TO_STOCK_PERMISSION);
  const params = await searchParams;
  const screen = resolveV2Screen(params);
  const page = Number(params.page) || 1;
  const limit = parseTablePageSize(params.limit ?? BRANCH_INVENTORY_V2_PAGE_SIZE);
  const q = params.q?.trim() ?? "";
  const statusCodeId = params.status?.trim() || undefined;
  const offPlanogram = params.offPlanogram === "1";
  const sku = params.sku?.trim() || undefined;
  // Series filters one open branch. The all-branches list ignores the param.
  const seriesOptions =
    screen.kind === "branch" ? await listBranchInventorySeriesOptionsAction() : [];
  const requestedSeriesId = screen.kind === "branch" ? (params.series?.trim() ?? "") : "";
  const seriesId = seriesOptions.some((option) => option.id === requestedSeriesId)
    ? requestedSeriesId
    : undefined;

  const [kpis, seriesSummary, groupResult, offPlanogramResult, approvalBranchIds, unread, cardAmounts, statusAmounts] =
    await Promise.all([
      getInventoryKpisAction(),
      getInventorySeriesSummaryAction(
        screen.kind === "branch"
          ? {
              branchId: screen.branchId,
              ...(seriesId ? { seriesId } : {}),
            }
          : {},
      ),
      listInventoryGroupsAction({ groupBy: "by-branch", all: true }),
      listInventoryGroupsAction({
        groupBy: "by-branch",
        all: true,
        offPlanogram: true,
      }),
      defectApprovalBranchIds(
        session.user.tenantId,
        session.user.id,
        session.user.permissions,
      ),
      getBranchInventoryUnreadAction(
        screen.kind === "branch"
          ? {
              branchId: screen.branchId,
              ...(seriesId ? { seriesId } : {}),
            }
          : undefined,
      ),
      screen.kind === "all"
        ? getBranchInventoryV2CardAmountsAction()
        : Promise.resolve(null),
      screen.kind === "branch"
        ? getBranchInventoryV2StatusAmountsAction(screen.branchId, seriesId)
        : Promise.resolve(null),
    ]);

  const branches = withoutSoldBranchRows(branchGroups(groupResult));
  const offPlanogramBranches = withoutSoldBranchRows(branchGroups(offPlanogramResult));
  const singleBranch = branches.length === 1;
  const seriesPanel = <InventorySeriesSummaryPanel summary={seriesSummary} />;

  return (
    <div className="space-y-6">
      {await renderScreen({
        screen,
        branches,
        offPlanogramBranches,
        totalUnits: kpis.totalUnits,
        statusCodes: kpis.statuses
          .map((status) => status.code)
          .filter((code) => !isBranchInventoryV2HiddenStatus(code)),
        cardAmounts,
        statusAmounts,
        page,
        limit,
        q,
        statusCodeId,
        offPlanogram,
        sku,
        seriesId,
        seriesOptions,
        singleBranch,
        approvalBranchIds,
        canChangeToStock,
        unreadByCode: unread.byCode,
        unreadByBranchCode: unread.byBranchCode,
        seriesSummary: seriesPanel,
      })}
    </div>
  );
}

async function renderScreen(input: {
  screen: V2Screen;
  branches: InventoryGroupBranchItemDto[];
  offPlanogramBranches: InventoryGroupBranchItemDto[];
  totalUnits: number;
  statusCodes: string[];
  cardAmounts: BranchInventoryV2CardAmounts | null;
  statusAmounts: BranchInventoryV2StatusAmounts | null;
  page: number;
  limit: number;
  q: string;
  statusCodeId?: string;
  offPlanogram: boolean;
  sku?: string;
  seriesId?: string;
  seriesOptions: BranchInventorySeriesOption[];
  singleBranch: boolean;
  approvalBranchIds: string[] | null;
  canChangeToStock: boolean;
  unreadByCode: Record<string, number>;
  unreadByBranchCode: Record<string, Record<string, number>>;
  seriesSummary?: ReactNode;
}) {
  const screen = input.screen;
  switch (screen.kind) {
    case "all":
      return (
        <BranchInventoryAllBranchesScreen
          branches={input.branches}
          offPlanogramBranches={input.offPlanogramBranches}
          cardAmounts={
            input.cardAmounts ?? {
              total: 0,
              inStock: 0,
              defective: 0,
              offPlanogram: 0,
            }
          }
          initialOffPlanogram={input.offPlanogram}
          unreadByBranchCode={input.unreadByBranchCode}
          seriesSummary={input.seriesSummary}
        />
      );
    case "branch": {
      const branchId = screen.branchId;
      const [statusOptions, modelGroups, scopedBranches, scopedOffPlanogram] = await Promise.all([
        listInventoryStatusOptionsAction({ includeDefective: true }),
        listInventoryGroupsAction({
          groupBy: "by-model",
          branchId,
          all: true,
          seriesId: input.seriesId,
        }),
        input.seriesId
          ? listInventoryGroupsAction({
              groupBy: "by-branch",
              branchId,
              all: true,
              seriesId: input.seriesId,
            })
          : Promise.resolve(null),
        input.seriesId
          ? listInventoryGroupsAction({
              groupBy: "by-branch",
              branchId,
              all: true,
              offPlanogram: true,
              seriesId: input.seriesId,
            })
          : Promise.resolve(null),
      ]);
      const statusCodeId = statusOptions.some(
        (option) =>
          option.id === input.statusCodeId &&
          isBranchInventoryV2HiddenStatus(option.code),
      )
        ? undefined
        : input.statusCodeId;
      const result = await listInventoryAction({
        page: input.page,
        limit: input.limit,
        branchId,
        statusCodes: input.statusCodes,
        statusCodeId,
        q: input.q,
        sku: input.sku,
        seriesId: input.seriesId,
        offPlanogram: input.offPlanogram,
      });
      const identity = input.branches.find((row) => row.branch.id === branchId) ?? null;
      const scopedBranch = scopedBranches
        ? (withoutSoldBranchRows(branchGroups(scopedBranches)).find(
            (row) => row.branch.id === branchId,
          ) ?? null)
        : null;
      const branch = input.seriesId
        ? (scopedBranch ?? (identity ? branchWithNoSeriesUnits(identity) : null))
        : identity;
      const offPlanogramRow = input.seriesId
        ? (scopedOffPlanogram
            ? (withoutSoldBranchRows(branchGroups(scopedOffPlanogram)).find(
                (row) => row.branch.id === branchId,
              ) ?? null)
            : null)
        : (input.offPlanogramBranches.find((row) => row.branch.id === branchId) ?? null);
      const offPlanogramCount = offPlanogramRow
        ? branchInventoryUnitTotal(offPlanogramRow.counts)
        : 0;
      const unreadIds = await listUnreadBranchInventoryIdsAction(
        result.items.map((item) => item.id),
      );
      return (
        <BranchInventorySerialScreen
          key={`${branchId}:${statusCodeId ?? ""}:${input.sku ?? ""}:${input.seriesId ?? ""}:${input.offPlanogram ? "1" : "0"}`}
          branchId={branchId}
          branch={branch}
          result={result}
          statusOptions={statusOptionsForBranch(statusOptions, branch, statusCodeId)}
          modelOptions={modelOptionsForBranch(modelGroups)}
          q={input.q}
          statusCodeId={statusCodeId}
          sku={input.sku}
          seriesId={input.seriesId}
          seriesOptions={input.seriesOptions}
          initialOffPlanogram={input.offPlanogram}
          limit={input.limit}
          approvalBranchIds={input.approvalBranchIds}
          canChangeToStock={input.canChangeToStock}
          singleBranch={input.singleBranch}
          offPlanogramCount={offPlanogramCount}
          statusAmounts={
            input.statusAmounts ?? {
              total: 0,
              offPlanogram: 0,
              byStatus: {},
            }
          }
          unreadByCode={input.unreadByCode}
          unreadIds={unreadIds}
          seriesSummary={input.seriesSummary}
        />
      );
    }
    default: {
      const unexpected: never = screen;
      return unexpected;
    }
  }
}
