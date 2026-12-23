import {
  MARKET_SURVEY_HREF,
  MARKET_SURVEY_REMINDER_ROLE,
  MARKET_SURVEY_REMINDER_TYPE,
  manilaWeekEnd,
  manilaWeekKey,
  manilaWeekStart,
  marketSurveyReminderDue,
  marketSurveyReminderText,
} from "@/features/competitors/lib/market-survey-reminder";
import { notificationService } from "@/features/notifications/services/notification.service";
import { prisma } from "@/lib/database/client";

export interface MarketSurveyReminderOutcome {
  due: boolean;
  week: string;
  notified: number;
}

/**
 * Sends this week's "no Market Survey" notice to each active PS who has logged no
 * observation since Monday. Safe to call often: a PS gets at most one notice a week.
 */
export async function runMarketSurveyReminders(now: Date): Promise<MarketSurveyReminderOutcome> {
  const week = manilaWeekKey(now);
  if (!marketSurveyReminderDue(now)) return { due: false, week, notified: 0 };

  const weekStart = manilaWeekStart(now);
  const users = await prisma.user.findMany({
    where: {
      deletedAt: null,
      disabledAt: null,
      userRoles: { some: { role: { slug: MARKET_SURVEY_REMINDER_ROLE } } },
    },
    select: { id: true, tenantId: true },
  });
  if (users.length === 0) return { due: true, week, notified: 0 };

  const userIds = users.map((user) => user.id);
  const [observed, alreadyNotified] = await Promise.all([
    prisma.competitorObservation.findMany({
      where: { createdById: { in: userIds }, createdAt: { gte: weekStart } },
      select: { createdById: true },
      distinct: ["createdById"],
    }),
    prisma.notification.findMany({
      where: {
        type: MARKET_SURVEY_REMINDER_TYPE,
        userId: { in: userIds },
        createdAt: { gte: weekStart },
        deletedAt: null,
      },
      select: { userId: true },
    }),
  ]);
  const skip = new Set<string>([
    ...observed.map((row) => row.createdById),
    ...alreadyNotified.flatMap((row) => (row.userId ? [row.userId] : [])),
  ]);

  const text = marketSurveyReminderText(week);
  const expiresAt = manilaWeekEnd(now);
  let notified = 0;
  for (const user of users) {
    if (skip.has(user.id)) continue;
    await notificationService.createNotification({
      tenantId: user.tenantId,
      data: {
        audience: "USER",
        userId: user.id,
        type: MARKET_SURVEY_REMINDER_TYPE,
        title: text.title,
        body: text.body,
        href: MARKET_SURVEY_HREF,
        metadata: { week },
        expiresAt,
      },
    });
    notified += 1;
  }
  return { due: true, week, notified };
}
