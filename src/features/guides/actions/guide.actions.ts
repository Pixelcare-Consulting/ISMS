"use server";

import { revalidatePath } from "next/cache";

import { guideService } from "@/features/guides/services/guide.service";
import { hasPermission, requireAuth } from "@/lib/auth/permissions";

export async function deleteGuideAction(id: string) {
  const session = await requireAuth();
  if (!hasPermission(session.user.permissions, "guides.manage")) {
    return { error: "You cannot change guides" };
  }

  try {
    await guideService.delete(session.user.tenantId, id);
    revalidatePath("/settings/profile");
    return { success: true as const };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not delete guide" };
  }
}
