"use server";

import { revalidatePath } from "next/cache";
import { parseTablePageSize } from "@/components/data-table/table-page-size";
import {
  DEFECT_PHOTO_MAX_BYTES,
  DEFECT_PHOTO_SIZE_ERROR,
  DEFECT_PHOTO_TYPE_ERROR,
  MAX_DEFECT_PHOTOS,
  isAllowedDefectPhoto,
} from "@/features/inventory/constants/defect-photos";
import { DEFECT_APPROVE_PERMISSION } from "@/features/inventory/lib/defect-approver";
import { defectReportPhotoUrl } from "@/features/inventory/lib/defect-report-photo";
import {
  decideDefectSchema,
  reportDefectSchema,
} from "@/features/inventory/schemas/defect.schema";
import { defectService } from "@/features/inventory/services/defect.service";
import { requirePermission } from "@/lib/auth/permissions";
import { prisma } from "@/lib/database/client";
import {
  buildDefectReportPhotoPath,
  getObjectStorage,
} from "@/lib/storage";

function revalidateInventoryPaths() {
  revalidatePath("/inventory");
  revalidatePath("/inventory/v2");
  revalidatePath("/inventory/serial-numbers");
  revalidatePath("/inventory/defect-approvals");
}

type StoredDefectPhoto = {
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
};

function pickedDefectPhotos(
  formData: FormData,
): { files: File[]; error?: undefined } | { files?: undefined; error: string } {
  const files = formData
    .getAll("photos")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);
  if (files.length === 0) return { error: "No file selected" };
  if (files.length > MAX_DEFECT_PHOTOS) {
    return { error: `You can attach up to ${MAX_DEFECT_PHOTOS} pictures` };
  }
  if (files.some((file) => !isAllowedDefectPhoto(file))) return { error: DEFECT_PHOTO_TYPE_ERROR };
  if (files.some((file) => file.size > DEFECT_PHOTO_MAX_BYTES)) {
    return { error: DEFECT_PHOTO_SIZE_ERROR };
  }
  return { files };
}

async function storeDefectPhotos(
  tenantId: string,
  reportId: string,
  files: readonly File[],
): Promise<StoredDefectPhoto[]> {
  const storage = await getObjectStorage();
  const uploaded: StoredDefectPhoto[] = [];
  for (const file of files) {
    const storagePath = buildDefectReportPhotoPath({
      tenantId,
      reportId,
      fileId: crypto.randomUUID(),
      fileName: file.name,
    });
    const mimeType = file.type || "application/octet-stream";
    await storage.upload({
      path: storagePath,
      body: Buffer.from(await file.arrayBuffer()),
      contentType: mimeType,
    });
    uploaded.push({ storagePath, fileName: file.name, mimeType, sizeBytes: file.size });
  }
  return uploaded;
}

export async function uploadDefectReportPhotoAction(formData: FormData) {
  const session = await requirePermission("inventory.view");
  try {
    const reportId = formData.get("reportId");
    if (typeof reportId !== "string" || !reportId) {
      return { error: "Missing report reference" as const };
    }

    const picked = pickedDefectPhotos(formData);
    if (!picked.files) return { error: picked.error };
    const uploaded = await storeDefectPhotos(session.user.tenantId, reportId, picked.files);

    return { success: true as const, photos: uploaded };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to upload photo",
    };
  }
}

/** Active problem descriptions — the same list pull-outs load. */
export async function listActiveProblemDescriptionsAction(): Promise<
  { items: { id: string; name: string }[] } | { error: string }
> {
  const session = await requirePermission("inventory.view");
  try {
    const items = await prisma.problemDescription.findMany({
      where: { tenantId: session.user.tenantId, recordStatus: "active" },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    });
    return { items };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to load problem descriptions",
    };
  }
}

export async function reportInventoryDefectAction(input: unknown) {
  const session = await requirePermission("inventory.view");
  const parsed = reportDefectSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  try {
    const report = await defectService.reportDefect({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      permissions: session.user.permissions,
      branchInventoryId: parsed.data.branchInventoryId,
      reason: parsed.data.reason,
      remarks: parsed.data.remarks,
      photos: parsed.data.photoPaths,
    });
    revalidateInventoryPaths();
    return { success: true as const, reportId: report.id };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to report defect",
    };
  }
}

export async function approveInventoryDefectAction(input: unknown) {
  const session = await requirePermission("inventory.view");
  const parsed = decideDefectSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  try {
    await defectService.approveDefect({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      permissions: session.user.permissions,
      reportId: parsed.data.reportId,
      decisionRemarks: parsed.data.decisionRemarks,
    });
    revalidateInventoryPaths();
    return { success: true as const };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to approve defect",
    };
  }
}

export async function rejectInventoryDefectAction(input: unknown) {
  const session = await requirePermission("inventory.view");
  const parsed = decideDefectSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  try {
    await defectService.rejectDefect({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      permissions: session.user.permissions,
      reportId: parsed.data.reportId,
      decisionRemarks: parsed.data.decisionRemarks,
    });
    revalidateInventoryPaths();
    return { success: true as const };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to reject defect",
    };
  }
}

export async function listPendingInventoryDefectsAction(input?: {
  page?: number;
  limit?: number;
}) {
  const session = await requirePermission(DEFECT_APPROVE_PERMISSION);
  const limit = parseTablePageSize(input?.limit);
  const result = await defectService.listPendingForUser(
    session.user.tenantId,
    session.user.id,
    session.user.permissions,
    { page: input?.page, limit },
  );

  return {
    items: result.items.map((row) => ({
      id: row.id,
      reason: row.reason,
      remarks: row.remarks,
      reportedAt: row.reportedAt.toISOString(),
      branch: row.branch,
      serialNumber: {
        id: row.serialNumber.id,
        serialNo: row.serialNumber.serialNo,
        model: row.serialNumber.model,
      },
      reporter: row.reporter,
      photos: row.photos.map((photo) => ({
        id: photo.id,
        fileName: photo.fileName,
        url: defectReportPhotoUrl(photo.storagePath),
      })),
      branchInventoryId: row.branchInventoryId,
    })),
    total: result.total,
    page: input?.page ?? 1,
    limit,
  };
}

async function loadDefectPicture(
  branchInventoryId: string,
  scope: "open" | "latest",
) {
  const session = await requirePermission("inventory.view");
  if (!branchInventoryId) {
    return { report: null as null };
  }
  const report = await defectService.getDefectPicture(
    session.user.tenantId,
    branchInventoryId,
    scope,
  );
  if (!report) {
    return { report: null as null };
  }
  return {
    report: {
      id: report.id,
      status: report.status,
      reason: report.reason,
      reportedAt: report.reportedAt.toISOString(),
      photos: report.photos.map((photo) => ({
        fileName: photo.fileName,
        url: defectReportPhotoUrl(photo.storagePath),
      })),
    },
  };
}

export async function getOpenDefectReportForInventoryAction(
  branchInventoryId: string,
) {
  return loadDefectPicture(branchInventoryId, "open");
}

/** Latest report for a unit, including an approved defect and its pictures. */
export async function getLatestDefectReportForInventoryAction(
  branchInventoryId: string,
) {
  return loadDefectPicture(branchInventoryId, "latest");
}

/** Pre-upload helper: managers with view can stage photos before report id exists. */
export async function uploadDefectReportPhotoDraftAction(formData: FormData) {
  const session = await requirePermission("inventory.view");
  try {
    const draftId = formData.get("draftId");
    const draftKey =
      typeof draftId === "string" && draftId ? draftId : crypto.randomUUID();

    const picked = pickedDefectPhotos(formData);
    if (!picked.files) return { error: picked.error };
    const uploaded = await storeDefectPhotos(
      session.user.tenantId,
      `draft-${draftKey}`,
      picked.files,
    );

    return { success: true as const, draftId: draftKey, photos: uploaded };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to upload photo",
    };
  }
}
