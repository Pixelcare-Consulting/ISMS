import { NextResponse } from "next/server";

import { MAINTENANCE_MODE } from "@/config/maintenance";
import { GUIDE_PERMISSIONS } from "@/features/guides/constants";
import { guideService } from "@/features/guides/services/guide.service";
import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/auth/permissions";
import { toAppSession } from "@/lib/auth/session";
import { getObjectStorage } from "@/lib/storage";
import { inlineContentDisposition } from "@/lib/storage/document-attachment-rules";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function maintenanceResponse() {
  return NextResponse.json(
    { error: "The system is under maintenance. Please try again later." },
    { status: 503, headers: { "Retry-After": "3600" } },
  );
}

/** `bytes=start-end`, `bytes=start-`, or `bytes=-suffix`. Null when the request has no range. */
function parseByteRange(
  header: string | null,
  size: number,
): { start: number; end: number } | null | "invalid" {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || size <= 0) return "invalid";
  const startText = match[1] ?? "";
  const endText = match[2] ?? "";
  if (startText === "" && endText === "") return "invalid";
  if (startText === "") {
    const suffix = Number(endText);
    if (!Number.isFinite(suffix) || suffix <= 0) return "invalid";
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(startText);
  const end = endText === "" ? size - 1 : Number(endText);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= size || start > end) {
    return "invalid";
  }
  return { start, end: Math.min(end, size - 1) };
}

function videoResponse(
  buffer: Buffer,
  request: Request,
  file: { mimeType: string; fileName: string },
) {
  const size = buffer.length;
  const headers: Record<string, string> = {
    "Content-Type": file.mimeType,
    "Content-Disposition": inlineContentDisposition(file.fileName),
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store",
  };
  const range = parseByteRange(request.headers.get("range"), size);
  if (range === "invalid") {
    headers["Content-Range"] = `bytes */${size}`;
    return new NextResponse(null, { status: 416, headers });
  }
  if (!range) {
    headers["Content-Length"] = String(size);
    return new NextResponse(new Uint8Array(buffer), { headers });
  }
  const slice = buffer.subarray(range.start, range.end + 1);
  headers["Content-Length"] = String(slice.length);
  headers["Content-Range"] = `bytes ${range.start}-${range.end}/${size}`;
  return new NextResponse(new Uint8Array(slice), { status: 206, headers });
}

/** Plays a guide video for someone who can view guides. */
export async function GET(request: Request, context: RouteContext) {
  if (MAINTENANCE_MODE) return maintenanceResponse();

  const session = toAppSession(await auth());
  if (!session?.user?.tenantId) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  if (!GUIDE_PERMISSIONS.some((permission) => hasPermission(session.user.permissions, permission))) {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  const { id } = await context.params;
  const file = await guideService.getVideoFile(session.user.tenantId, id);
  if (!file?.mimeType || !file.fileName) return NextResponse.json({ error: "Not found" }, { status: 404 });

  try {
    const { buffer } = await getObjectStorage().download(file.storagePath!);
    return videoResponse(buffer, request, { mimeType: file.mimeType, fileName: file.fileName });
  } catch {
    return NextResponse.json({ error: "File missing" }, { status: 404 });
  }
}
