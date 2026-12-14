import type { Prisma } from "@prisma/client";

import { aorRepository } from "@/features/aors/repositories/aor.repository";
import { isBranchScopeUnrestricted } from "@/features/logistics/services/logistics-posting-access";

/** Branches and source warehouses a person's area of responsibility covers. */
export interface DeliveryListScope {
  branchIds: string[];
  warehouseIds: string[];
}

/**
 * Same rule as `authorizeDeliveryScope`: a delivery is in scope when the AOR covers its
 * destination branch or source warehouse. `null` matches every delivery (branches.manage,
 * or no AOR rows).
 */
export async function resolveDeliveryListScope(actor: {
  tenantId: string;
  userId: string;
  permissions?: string[];
}): Promise<DeliveryListScope | null> {
  if (isBranchScopeUnrestricted(actor.permissions)) return null;
  const scope = await aorRepository.listScopeForUser(actor.tenantId, actor.userId);
  if (!scope.hasRows) return null;
  return { branchIds: scope.branchIds, warehouseIds: scope.warehouseIds };
}

export function deliveryListWhere(
  scope: DeliveryListScope | null,
): Prisma.BranchDeliveryWhereInput {
  if (scope === null) return {};
  return {
    OR: [
      { branchId: { in: scope.branchIds } },
      { sourceWarehouseId: { in: scope.warehouseIds } },
    ],
  };
}

/** `scope` is the branch list from `resolveLogisticsBranchScope`; `null` matches every branch. */
export function pulloutListWhere(scope: string[] | null): Prisma.BranchPulloutWhereInput {
  if (scope === null) return {};
  return { branchId: { in: scope } };
}
