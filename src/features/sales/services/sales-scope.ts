import { aorService } from "@/features/aors/services/aor.service";
import { hasPermission } from "@/lib/auth/permissions";

/** Admins / master-data managers see every branch's sales and returns. */
export function isSalesBranchUnrestricted(permissions: string[] | undefined): boolean {
  return (
    hasPermission(permissions, "branches.manage") ||
    hasPermission(permissions, "master_data.manage")
  );
}

/**
 * Sold branches the user may see in branch Sales and Returns / Replacement.
 * `null` = unrestricted. An empty list means no AOR branch, so nothing is listed.
 * Same shape as `resolveScIdsForUser` on the service center side.
 */
export async function resolveSalesBranchIdsForUser(
  tenantId: string,
  userId: string,
  permissions: string[] | undefined,
): Promise<string[] | null> {
  if (isSalesBranchUnrestricted(permissions)) return null;
  return aorService.getBranchIdsForUser(tenantId, userId);
}

