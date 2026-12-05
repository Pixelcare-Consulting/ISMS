"use server";

import { RETURNS_ACCESS_PERMISSIONS } from "@/features/returns/constants/returns-permissions";
import { returnsKpiService } from "@/features/returns/services/returns-kpi.service";
import { resolveSalesBranchIdsForUser } from "@/features/sales/services/sales-scope";
import { resolveScIdsForUser } from "@/features/service-center-ops/services/sc-scope";
import { requireAnyPermission } from "@/lib/auth/permissions";

export async function getReturnsKpisAction() {
  const session = await requireAnyPermission([...RETURNS_ACCESS_PERMISSIONS]);
  const { tenantId, id: userId, permissions } = session.user;

  const [branchIds, serviceCenterIds] = await Promise.all([
    resolveSalesBranchIdsForUser(tenantId, userId, permissions),
    resolveScIdsForUser(tenantId, userId, permissions),
  ]);

  return returnsKpiService.getAllTabsKpis(tenantId, { branchIds, serviceCenterIds });
}
