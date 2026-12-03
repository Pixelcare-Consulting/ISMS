import { NextResponse } from "next/server";

import { TRANSFERS_PAGE_PERMISSIONS } from "@/features/logistics/constants/logistics-permissions";
import { transferPostingService } from "@/features/logistics/services/transfer-posting.service";
import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/auth/permissions";
import { toAppSession } from "@/lib/auth/session";
import { getObjectStorage } from "@/lib/storage";
import { inlineContentDisposition } from "@/lib/storage/document-attachment-rules";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** Serves a transfer attachment to anyone who can open that transfer. */
export async function GET(_request: Request, context: RouteContext) {
  const session = toAppSession(await auth());
  if (!session?.user?.tenantId) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  const { permissions } = session.user;
  if (!TRANSFERS_PAGE_PERMISSIONS.some((permission) => hasPermission(permissions, permission))) {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  const { id } = await context.params;
  const attachment = await transferPostingService.getAttachment(
    {
      tenantId: session.user.tenantId,
      userId: session.user.id,
      permissions,
    },
    id,
  );
  if (!attachment) return NextResponse.json({ error: "Not found" }, { status: 404 });

  try {
    const { buffer } = await getObjectStorage().download(attachment.storagePath);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": attachment.mimeType,
        "Content-Disposition": inlineContentDisposition(attachment.fileName),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "File missing" }, { status: 404 });
  }
}
