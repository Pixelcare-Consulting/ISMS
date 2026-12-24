import { NextResponse } from "next/server";

import { runMarketSurveyReminders } from "@/features/competitors/services/market-survey-reminder.service";
import { logger } from "@/lib/shared/logger";

/**
 * Weekly Market Survey reminder, called on a schedule by the `cron` container
 * (docker-compose.yml) with the other `/api/cron/*` routes. From Friday 9:00 AM
 * Manila, each PS with no observation since Monday gets one notice for the week.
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

  try {
    const outcome = await runMarketSurveyReminders(new Date());
    return NextResponse.json({ ranAt: new Date().toISOString(), ...outcome });
  } catch {
    logger.error({ event: "market_survey.reminders.cron.failed" }, "market survey reminders cron failed");
    return NextResponse.json({ error: "The Market Survey reminder run could not finish." }, { status: 500 });
  }
}
