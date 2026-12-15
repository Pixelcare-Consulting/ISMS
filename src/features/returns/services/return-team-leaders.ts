import { orderRepository } from "@/features/orders/repositories/order.repository";

/**
 * Team Leader names per branch for the Returns lists (branch Returns and SC Returns).
 * Same AOR rules as the Orders "TL name" column: an active branch AOR on the branch, or
 * an active dealer AOR on an active branch's dealer.
 */
export async function loadReturnTeamLeaderNames(
  tenantId: string,
  branchIds: ReadonlyArray<string | null | undefined>,
): Promise<Map<string, string[]>> {
  const ids = branchIds.filter((id): id is string => Boolean(id));
  const leadersByBranch = await orderRepository.listTeamLeadersByBranch(tenantId, ids);
  return new Map(
    [...leadersByBranch].map(([branchId, leaders]) => [
      branchId,
      leaders.map((leader) => leader.name),
    ]),
  );
}
