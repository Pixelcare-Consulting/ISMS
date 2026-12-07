import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { MAINTENANCE_MODE } from "@/config/maintenance";
import { guideService } from "@/features/guides/services/guide.service";
import { guideKindSchema } from "@/features/guides/schemas/guide.schema";
import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/auth/permissions";
import { toAppSession } from "@/lib/auth/session";

function errorMessage(error: unknown) {
  if (error instanceof ZodError) return error.issues[0]?.message ?? "Invalid input";
  if (error instanceof Error) return error.message;
  return "Could not save guide";
}

function maintenanceResponse() {
  return NextResponse.json(
    { error: "The system is under maintenance. Please try again later." },
    { status: 503, headers: { "Retry-After": "3600" } },
  );
}

/** Saves a guide video or link for a role that can manage guides. */
export async function POST(request: Request) {
  if (MAINTENANCE_MODE) return maintenanceResponse();

  const session = toAppSession(await auth());
  if (!session?.user?.tenantId) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  if (!hasPermission(session.user.permissions, "guides.manage")) {
    return NextResponse.json({ error: "You cannot change guides" }, { status: 403 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Could not read the upload" }, { status: 400 });
  }

  const title = String(form.get("title") ?? "");
  const kindResult = guideKindSchema.safeParse(String(form.get("kind") ?? ""));
  if (!kindResult.success) {
    return NextResponse.json({ error: "Choose a video or a link" }, { status: 400 });
  }
  const fileValue = form.get("file");
  const file = fileValue instanceof File && fileValue.size > 0 ? fileValue : null;
  const idValue = String(form.get("id") ?? "").trim();

  try {
    const guide = await guideService.save({
      tenantId: session.user.tenantId,
      userId: session.user.id,
      id: idValue || null,
      title,
      kind: kindResult.data,
      url: String(form.get("url") ?? ""),
      file,
    });
    revalidatePath("/settings/profile");
    return NextResponse.json({ guide });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 400 });
  }
}
