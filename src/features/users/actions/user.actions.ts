"use server";

import { revalidatePath } from "next/cache";

import { createUserSchema } from "@/features/users/schemas/create-user.schema";
import { userService } from "@/features/users/services/user.service";
import { updateUserSchema } from "@/features/users/schemas/update-user.schema";
import {
  USERS_ENABLE_ACCOUNT,
  USERS_RESET_SESSION,
} from "@/features/users/constants/user-permissions";
import { requireAuth, requirePermission } from "@/lib/auth/permissions";

function readRoleSlugs(formData: FormData) {
  return formData
    .getAll("roleSlugs")
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.trim())
    .filter(Boolean);
}

export async function listUsersAction() {
  const session = await requirePermission("users.manage");
  // Organization Users includes Super Admin. Role pickers and AOR lists stay filtered.
  return userService.listUsers(session.user.tenantId, true);
}

export async function listRolesAction() {
  const session = await requireAuth();
  return userService.listRoles(session.user.tenantId);
}

export async function listDepartmentsAction() {
  const session = await requireAuth();
  return userService.listDepartments(session.user.tenantId);
}

export async function listRolesManageAction() {
  const session = await requirePermission("roles.manage");
  return userService.listRoles(session.user.tenantId);
}

export async function createUserAction(formData: FormData) {
  const session = await requirePermission("users.manage");
  const parsed = createUserSchema.safeParse({
    email: formData.get("email"),
    name: formData.get("name"),
    password: formData.get("password"),
    roleSlugs: readRoleSlugs(formData),
    departmentId: formData.get("departmentId") || undefined,
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  try {
    const user = await userService.createUser({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      ...parsed.data,
    });
    revalidatePath("/settings/users");
    return { success: true, user };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to create user",
    };
  }
}

export async function updateUserAction(formData: FormData) {
  const session = await requirePermission("users.manage");
  const parsed = updateUserSchema.safeParse({
    userId: formData.get("userId"),
    name: formData.get("name"),
    roleSlugs: readRoleSlugs(formData),
    departmentId: formData.get("departmentId") || null,
    password: formData.get("password") || undefined,
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  try {
    const user = await userService.updateUser({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      ...parsed.data,
      departmentId: parsed.data.departmentId ?? null,
    });
    revalidatePath("/settings/users");
    revalidatePath("/dashboard");
    return { success: true, user };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to update user",
    };
  }
}

export async function deleteUserAction(userId: string) {
  const session = await requirePermission("users.manage");

  if (!userId) {
    return { error: "User is required" };
  }

  try {
    await userService.deleteUser({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      userId,
    });
    revalidatePath("/settings/users");
    revalidatePath("/dashboard");
    return { success: true, userId };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to delete user",
    };
  }
}

export async function resetUserSessionAction(userId: string) {
  const session = await requirePermission(USERS_RESET_SESSION);

  if (!userId) {
    return { error: "User is required" };
  }

  try {
    const { cleared } = await userService.resetUserSessions({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      userId,
    });
    revalidatePath("/settings/users");
    revalidatePath("/dashboard/site-traffic");
    return { success: true, cleared };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to reset session",
    };
  }
}

export async function disableUserAction(userId: string) {
  const session = await requirePermission(USERS_ENABLE_ACCOUNT);

  if (!userId) {
    return { error: "User is required" };
  }

  try {
    await userService.disableUser({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      userId,
    });
    revalidatePath("/settings/users");
    return { success: true, userId };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to disable account",
    };
  }
}

export async function enableUserAction(userId: string) {
  const session = await requirePermission(USERS_ENABLE_ACCOUNT);

  if (!userId) {
    return { error: "User is required" };
  }

  try {
    await userService.enableUser({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      userId,
    });
    revalidatePath("/settings/users");
    return { success: true, userId };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to enable account",
    };
  }
}
