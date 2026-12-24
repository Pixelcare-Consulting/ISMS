import { prisma } from "@/lib/database/client";
import { notificationService } from "@/features/notifications/services/notification.service";
import { runMarketSurveyReminders } from "@/features/competitors/services/market-survey-reminder.service";

jest.mock("@/lib/database/client", () => ({
  prisma: {
    user: { findMany: jest.fn() },
    competitorObservation: { findMany: jest.fn() },
    notification: { findMany: jest.fn() },
  },
}));
jest.mock("@/features/notifications/services/notification.service", () => ({
  notificationService: { createNotification: jest.fn() },
}));

const FRIDAY_10AM = new Date("2026-12-25T10:00:00+08:00");

describe("runMarketSurveyReminders", () => {
  beforeEach(() => jest.clearAllMocks());

  it("does nothing before Friday 9:00 AM", async () => {
    const outcome = await runMarketSurveyReminders(new Date("2026-12-23T10:00:00+08:00"));
    expect(outcome).toEqual({ due: false, week: "2026-12-21", notified: 0 });
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });

  it("notifies only PS with no observation and no notice this week", async () => {
    (prisma.user.findMany as jest.Mock).mockResolvedValue([
      { id: "ps-quiet", tenantId: "t1" },
      { id: "ps-logged", tenantId: "t1" },
      { id: "ps-told", tenantId: "t1" },
    ]);
    (prisma.competitorObservation.findMany as jest.Mock).mockResolvedValue([{ createdById: "ps-logged" }]);
    (prisma.notification.findMany as jest.Mock).mockResolvedValue([{ userId: "ps-told" }]);

    const outcome = await runMarketSurveyReminders(FRIDAY_10AM);

    expect(outcome).toEqual({ due: true, week: "2026-12-21", notified: 1 });
    expect(notificationService.createNotification).toHaveBeenCalledTimes(1);
    expect(notificationService.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: "t1",
        data: expect.objectContaining({
          audience: "USER",
          userId: "ps-quiet",
          type: "market_survey.missing",
          href: "/competitors",
        }),
      }),
    );
  });
});
