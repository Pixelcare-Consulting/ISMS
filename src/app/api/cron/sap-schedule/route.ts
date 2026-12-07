import { NextResponse } from "next/server";

import { runDueSapScheduledChecks } from "@/features/sap/services/sap-scheduled-check.service";
import { prisma } from "@/lib/database/client";
import { logger } from "@/lib/shared/logger";

/**
 * The scheduled Check SAP, called every minute by the `cron` container (docker-compose*.yml).
 *
 * Each tick runs only what is due by the schedules in Settings → SAP integration → Scheduled
 * checks: deliveries (Copy To follow-up, SC order DRs) and pull-outs. Writes like the Check
 * SAP buttons do; master-data syncs stay manual. See `sap-scheduled-check.service.ts`.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  // Without a secret configured the route stays closed rather than running for anyone
  // who finds the URL.
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const configs = await prisma.sapServiceLayerConfig.findMany({
    where: { isEnabled: true },
    select: { tenantId: true },
    distinct: ["tenantId"],
  });

  const now = new Date();
  const tenants: Record<string, unknown>[] = [];
  for (const config of configs) {
    try {
      const jobs = await runDueSapScheduledChecks(config.tenantId, now);
      // Quiet ticks (nothing due) stay out of the container log.
      if (jobs.some((job) => job.ran || job.status)) tenants.push({ tenantId: config.tenantId, jobs });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unknown error";
      // One tenant's trouble must not stop the others.
      logger.error({ tenantId: config.tenantId, err: message }, "sap scheduled check failed");
      tenants.push({ tenantId: config.tenantId, error: message });
    }
  }

  return NextResponse.json({ ranAt: now.toISOString(), tenants });
}
