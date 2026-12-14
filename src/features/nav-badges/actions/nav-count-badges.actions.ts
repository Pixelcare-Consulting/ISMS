"use server";

import type { BranchOrderType } from "@prisma/client";

import {
  getDeliveryActionableStatusCodes,
  getPulloutActionableStatusCodes,
} from "@/features/logistics/constants/logistics-actionable-statuses";
import {
  resolveLogisticsBranchScope,
  transferActionableWhere,
} from "@/features/logistics/lib/transfer-visibility";
import {
  canAccessLogistics,
  canViewPullouts,
  resolveLogisticsCapabilities,
  resolvePulloutCapabilities,
} from "@/features/logistics/constants/logistics-permissions";
import { transferApprovalBranchIds } from "@/features/logistics/lib/transfer-approver";
import {
  deliveryListWhere,
  pulloutListWhere,
  resolveDeliveryListScope,
} from "@/features/logistics/lib/logistics-list-scope";
import { logisticsRepository } from "@/features/logistics/repositories/logistics.repository";
import { monthlySirService } from "@/features/monthly-sir/services/monthly-sir.service";
import {
  canAccessOrderType,
  hasAnyOrderPermission,
} from "@/features/orders/constants/order-permissions";
import { getOrderActionableQueueStatuses } from "@/features/orders/constants/order-workflow";
import { orderService } from "@/features/orders/services/order.service";
import { getReturnsActionableApprovalStatuses } from "@/features/returns/constants/returns-actionable-statuses";
import {
  canViewApprovalsTab,
  resolveReturnsCapabilities,
} from "@/features/returns/constants/returns-permissions";
import { returnsKpiService } from "@/features/returns/services/returns-kpi.service";
import { canProcessScServiceReturns } from "@/features/service-center-ops/constants/sc-permissions";
import { scServiceReturnsRepository } from "@/features/service-center-ops/repositories/sc-service-returns.repository";
import { resolveSalesBranchIdsForUser } from "@/features/sales/services/sales-scope";
import { resolveScIdsForUser } from "@/features/service-center-ops/services/sc-scope";
import { getUserBranchIds } from "@/lib/aor/scope";
import { hasPermission, requireAuth } from "@/lib/auth/permissions";

export type WorkflowNavCountBadges = {
  monthlySirPending: number;
  ordersManualQueue: number;
  ordersSpecialQueue: number;
  ordersAutoReplenishQueue: number;
  returnsApprovals: number;
  scServiceReturns: number;
  logisticsDeliveries: number;
  logisticsTransfers: number;
  logisticsPullouts: number;
};

const EMPTY_WORKFLOW_BADGES: WorkflowNavCountBadges = {
  monthlySirPending: 0,
  ordersManualQueue: 0,
  ordersSpecialQueue: 0,
  ordersAutoReplenishQueue: 0,
  returnsApprovals: 0,
  scServiceReturns: 0,
  logisticsDeliveries: 0,
  logisticsTransfers: 0,
  logisticsPullouts: 0,
};

function isInventoryUnrestricted(permissions: string[] | undefined) {
  return (
    hasPermission(permissions, "branches.manage") ||
    hasPermission(permissions, "master_data.manage")
  );
}

function hasFullOrderAccess(permissions: string[] | undefined) {
  return (
    hasAnyOrderPermission(permissions, "approve") ||
    hasPermission(permissions, "branches.manage")
  );
}

async function countOrderQueue(
  tenantId: string,
  userId: string,
  permissions: string[] | undefined,
  orderType: BranchOrderType,
): Promise<number> {
  if (!canAccessOrderType(permissions, orderType)) return 0;
  const statuses = getOrderActionableQueueStatuses(orderType, permissions);
  if (statuses.length === 0) return 0;
  return orderService.countActionableQueue(
    tenantId,
    userId,
    hasFullOrderAccess(permissions),
    orderType,
    statuses,
  );
}

/**
 * Live sidebar counts for workflow queues (permission / role / AOR scoped).
 * Safe for layout: never throws; returns zeros when unauthorized.
 */
export async function getWorkflowNavCountBadgesAction(): Promise<WorkflowNavCountBadges> {
  try {
    const session = await requireAuth();
    const tenantId = session.user.tenantId;
    const userId = session.user.id;
    const permissions = session.user.permissions;

    const [
      monthlySirPending,
      ordersManualQueue,
      ordersSpecialQueue,
      ordersAutoReplenishQueue,
      returnsApprovals,
      scServiceReturns,
      logisticsDeliveries,
      logisticsTransfers,
      logisticsPullouts,
    ] = await Promise.all([
      (async () => {
        if (!hasPermission(permissions, "inventory.manage")) return 0;
        return monthlySirService.countPendingForUser(
          tenantId,
          userId,
          isInventoryUnrestricted(permissions),
        );
      })(),
      countOrderQueue(tenantId, userId, permissions, "manual"),
      countOrderQueue(tenantId, userId, permissions, "special"),
      countOrderQueue(tenantId, userId, permissions, "auto_replenish"),
      (async () => {
        if (!canViewApprovalsTab(permissions)) return 0;
        const capabilities = resolveReturnsCapabilities(permissions);
        const statuses = getReturnsActionableApprovalStatuses(capabilities);
        if (statuses.length === 0) return 0;
        const [branchIds, serviceCenterIds] = await Promise.all([
          resolveSalesBranchIdsForUser(tenantId, userId, permissions),
          resolveScIdsForUser(tenantId, userId, permissions),
        ]);
        return returnsKpiService.countActionableApprovals(
          tenantId,
          { branchIds, serviceCenterIds },
          statuses,
        );
      })(),
      (async () => {
        if (!canProcessScServiceReturns(permissions)) return 0;
        const scopedIds = await resolveScIdsForUser(tenantId, userId, permissions);
        return scServiceReturnsRepository.countPendingSc(tenantId, scopedIds);
      })(),
      (async () => {
        if (!canAccessLogistics(permissions)) return 0;
        const caps = resolveLogisticsCapabilities(permissions);
        const codes = getDeliveryActionableStatusCodes(caps);
        const scope = await resolveDeliveryListScope({ tenantId, userId, permissions });
        return logisticsRepository.countDeliveriesByStatusCodes(
          tenantId,
          codes,
          deliveryListWhere(scope),
        );
      })(),
      (async () => {
        if (!canAccessLogistics(permissions)) return 0;
        const caps = resolveLogisticsCapabilities(permissions);
        const [scope, assignedBranchIds] = await Promise.all([
          resolveLogisticsBranchScope({ tenantId, userId, permissions }),
          getUserBranchIds(tenantId, userId),
        ]);
        const where = transferActionableWhere(
          scope,
          caps,
          transferApprovalBranchIds(permissions, assignedBranchIds),
        );
        if (!where) return 0;
        return logisticsRepository.countAllTransfers(tenantId, where);
      })(),
      (async () => {
        if (!canViewPullouts(permissions)) return 0;
        const caps = resolvePulloutCapabilities(permissions);
        const codes = getPulloutActionableStatusCodes(caps);
        const scope = await resolveLogisticsBranchScope({ tenantId, userId, permissions });
        return logisticsRepository.countPulloutsByStatusCodes(
          tenantId,
          codes,
          pulloutListWhere(scope),
        );
      })(),
    ]);

    return {
      monthlySirPending,
      ordersManualQueue,
      ordersSpecialQueue,
      ordersAutoReplenishQueue,
      returnsApprovals,
      scServiceReturns,
      logisticsDeliveries,
      logisticsTransfers,
      logisticsPullouts,
    };
  } catch {
    return { ...EMPTY_WORKFLOW_BADGES };
  }
}
