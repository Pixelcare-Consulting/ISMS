import { randomUUID } from "node:crypto";

import { guideLinkSchema, guideTitleSchema } from "@/features/guides/schemas/guide.schema";
import { guideVideoError, guideVideoMime } from "@/features/guides/constants";
import { prisma } from "@/lib/database/client";
import { buildGuideVideoPath, getObjectStorage } from "@/lib/storage";

export interface GuideDto {
  id: string;
  title: string;
  kind: "video" | "link";
  url: string | null;
  fileName: string | null;
}

function toDto(row: {
  id: string;
  title: string;
  kind: string;
  url: string | null;
  fileName: string | null;
}): GuideDto {
  return {
    id: row.id,
    title: row.title,
    kind: row.kind === "video" ? "video" : "link",
    url: row.url,
    fileName: row.fileName,
  };
}

async function removeStoredFile(storagePath: string | null | undefined) {
  if (!storagePath) return;
  try {
    await getObjectStorage().remove(storagePath);
  } catch {
    // The row is already gone or the file was never written.
  }
}

export const guideService = {
  async list(tenantId: string): Promise<GuideDto[]> {
    const rows = await prisma.guide.findMany({
      where: { tenantId },
      orderBy: [{ createdAt: "asc" }],
      select: { id: true, title: true, kind: true, url: true, fileName: true },
    });
    return rows.map(toDto);
  },

  async getVideoFile(tenantId: string, id: string) {
    const row = await prisma.guide.findFirst({
      where: { id, tenantId, kind: "video" },
      select: { storagePath: true, fileName: true, mimeType: true },
    });
    if (!row?.storagePath || !row.fileName || !row.mimeType) return null;
    return row;
  },

  async save(input: {
    tenantId: string;
    userId: string;
    id?: string | null;
    title: string;
    kind: "video" | "link";
    url?: string | null;
    file?: File | null;
  }): Promise<GuideDto> {
    const title = guideTitleSchema.parse(input.title);
    const existing = input.id
      ? await prisma.guide.findFirst({ where: { id: input.id, tenantId: input.tenantId } })
      : null;
    if (input.id && !existing) throw new Error("Guide not found");

    if (input.kind === "link") {
      const url = guideLinkSchema.parse(input.url ?? "");
      if (existing) {
        const previousPath = existing.storagePath;
        const row = await prisma.guide.update({
          where: { id: existing.id },
          data: {
            title,
            kind: "link",
            url,
            fileName: null,
            storagePath: null,
            mimeType: null,
            sizeBytes: null,
          },
        });
        await removeStoredFile(previousPath);
        return toDto(row);
      }
      const row = await prisma.guide.create({
        data: {
          tenantId: input.tenantId,
          title,
          kind: "link",
          url,
          createdById: input.userId,
        },
      });
      return toDto(row);
    }

    const file = input.file;
    if (!file && !existing?.storagePath) throw new Error("Choose a video file");
    if (file) {
      const problem = guideVideoError({ type: file.type, name: file.name, size: file.size });
      if (problem) throw new Error(problem);
    }

    const guideId = existing?.id ?? randomUUID().replace(/-/g, "").slice(0, 25);
    let uploadedPath: string | null = null;
    if (file) {
      const fileId = randomUUID();
      uploadedPath = buildGuideVideoPath({
        tenantId: input.tenantId,
        guideId,
        fileId,
        fileName: file.name,
      });
      await getObjectStorage().upload({
        path: uploadedPath,
        body: Buffer.from(await file.arrayBuffer()),
        contentType: guideVideoMime(file),
      });
    }

    try {
      if (existing) {
        const row = await prisma.guide.update({
          where: { id: existing.id },
          data: {
            title,
            kind: "video",
            url: null,
            ...(file && uploadedPath
              ? {
                  fileName: file.name,
                  storagePath: uploadedPath,
                  mimeType: guideVideoMime(file),
                  sizeBytes: file.size,
                }
              : {}),
          },
        });
        if (file && existing.storagePath && existing.storagePath !== uploadedPath) {
          await removeStoredFile(existing.storagePath);
        }
        return toDto(row);
      }

      const row = await prisma.guide.create({
        data: {
          id: guideId,
          tenantId: input.tenantId,
          title,
          kind: "video",
          fileName: file!.name,
          storagePath: uploadedPath,
          mimeType: guideVideoMime(file!),
          sizeBytes: file!.size,
          createdById: input.userId,
        },
      });
      return toDto(row);
    } catch (error) {
      await removeStoredFile(uploadedPath);
      throw error;
    }
  },

  async delete(tenantId: string, id: string) {
    const existing = await prisma.guide.findFirst({ where: { id, tenantId } });
    if (!existing) throw new Error("Guide not found");
    await prisma.guide.delete({ where: { id: existing.id } });
    await removeStoredFile(existing.storagePath);
  },
};
