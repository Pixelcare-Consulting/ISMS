"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { auditService } from "@/features/audit/services/audit.service";
import { serviceCenterRepository } from "@/features/service-centers/repositories/service-center.repository";
import { serviceCenterSapSyncService } from "@/features/service-centers/services/service-center-sap-sync.service";
import { SAP_MANAGE } from "@/features/sap/constants/sap-permissions";
import { requirePermission } from "@/lib/auth/permissions";
import { prisma } from "@/lib/database/client";

function revalidate() {
  revalidatePath("/settings/service-centers");
}

export async function listServiceCentersAction() {
  const session = await requirePermission("service_centers.manage");
  return serviceCenterRepository.listByTenant(session.user.tenantId);
}

export async function listServiceCenterFormOptionsAction() {
  const session = await requirePermission("service_centers.manage");
  const tenantId = session.user.tenantId;
  const [areas, regions, provinces, dealerAreas, branchAreas] = await Promise.all([
    prisma.area.findMany({ where: { tenantId }, orderBy: { name: "asc" } }),
    prisma.region.findMany({ where: { tenantId }, orderBy: { name: "asc" } }),
    prisma.province.findMany({ where: { tenantId }, orderBy: { name: "asc" } }),
    prisma.dealerArea.findMany({ where: { tenantId }, orderBy: { name: "asc" } }),
    prisma.branchArea.findMany({ where: { tenantId }, orderBy: { name: "asc" } }),
  ]);
  return { areas, regions, provinces, dealerAreas, branchAreas };
}

export async function createServiceCenterAction(input: unknown) {
  const session = await requirePermission("service_centers.manage");
  const parsed = z
    .object({
      sapCode: z.string().min(1).max(32),
      name: z.string().min(1).max(120),
      areaId: z.string().optional().nullable(),
    })
    .safeParse(input);
  if (!parsed.success) return { error: "Invalid input" };
  try {
    const center = await serviceCenterRepository.create(session.user.tenantId, parsed.data);
    revalidate();
    return { success: true as const, center };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to create service center" };
  }
}

export async function addServiceCenterLocationAction(input: unknown) {
  const session = await requirePermission("service_centers.manage");
  const parsed = z
    .object({
      serviceCenterId: z.string().min(1),
      code: z.string().trim().min(1).max(32),
      name: z.string().trim().min(1).max(120),
      areaId: z.string().optional().nullable(),
      dealerAreaId: z.string().optional().nullable(),
      regionId: z.string().optional().nullable(),
      provinceId: z.string().optional().nullable(),
      branchAreaId: z.string().optional().nullable(),
    })
    .safeParse(input);
  if (!parsed.success) return { error: "Invalid input" };
  try {
    const { serviceCenterId, ...data } = parsed.data;
    const location = await serviceCenterRepository.addLocation(
      session.user.tenantId,
      serviceCenterId,
      data,
    );
    revalidate();
    return { success: true as const, location };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to add location" };
  }
}

export async function setServiceCenterDefaultLocationAction(input: unknown) {
  const session = await requirePermission("service_centers.manage");
  const parsed = z
    .object({
      serviceCenterId: z.string().min(1),
      locationId: z.string().min(1),
      isDefault: z.boolean(),
    })
    .safeParse(input);
  if (!parsed.success) return { error: "Invalid input" };
  try {
    await serviceCenterRepository.setDefaultLocation(
      session.user.tenantId,
      parsed.data.serviceCenterId,
      parsed.data.locationId,
      parsed.data.isDefault,
    );
    revalidate();
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to set the default location" };
  }
}

export async function deleteServiceCenterLocationAction(id: string) {
  const session = await requirePermission("service_centers.manage");
  try {
    const deleted = await serviceCenterRepository.deleteLocation(session.user.tenantId, id);
    await auditService.log({
      tenantId: session.user.tenantId,
      userId: session.user.id,
      action: "service_center.location_deleted",
      entityType: "ServiceCenterLocation",
      entityId: id,
      metadata: {
        serviceCenterId: deleted.serviceCenterId,
        serviceCenterCode: deleted.serviceCenterSapCode,
        locationCode: deleted.code,
      },
    });
    revalidate();
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to delete location" };
  }
}

/** Import SAP cost centres on dimension 5 as ISMS service centres. */
export async function syncServiceCentersFromSapAction() {
  const session = await requirePermission(SAP_MANAGE);
  try {
    const result = await serviceCenterSapSyncService.syncFromSap(
      session.user.tenantId,
      session.user.id,
    );
    revalidate();
    return { success: true as const, result };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to sync service centres from SAP",
    };
  }
}
