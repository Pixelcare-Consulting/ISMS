import {
  manilaWeekEnd,
  manilaWeekKey,
  manilaWeekStart,
  marketSurveyReminderDue,
} from "@/features/competitors/lib/market-survey-reminder";

// Manila is UTC+8.
const at = (manila: string) => new Date(`${manila}+08:00`);

describe("weekly Market Survey reminder timing", () => {
  it("uses Monday 00:00 Manila as the start of the week", () => {
    expect(manilaWeekStart(at("2026-12-23T10:00:00")).toISOString()).toBe("2026-12-20T16:00:00.000Z");
    expect(manilaWeekKey(at("2026-12-27T23:59:00"))).toBe("2026-12-21");
    expect(manilaWeekKey(at("2026-12-28T00:00:00"))).toBe("2026-12-28");
    expect(manilaWeekEnd(at("2026-12-23T10:00:00")).toISOString()).toBe("2026-12-27T16:00:00.000Z");
  });

  it("is due from Friday 9:00 AM to the end of Sunday", () => {
    expect(marketSurveyReminderDue(at("2026-12-24T23:00:00"))).toBe(false); // Thursday
    expect(marketSurveyReminderDue(at("2026-12-25T08:59:00"))).toBe(false); // Friday early
    expect(marketSurveyReminderDue(at("2026-12-25T09:00:00"))).toBe(true);
    expect(marketSurveyReminderDue(at("2026-12-27T23:59:00"))).toBe(true); // Sunday
    expect(marketSurveyReminderDue(at("2026-12-28T09:00:00"))).toBe(false); // Monday
  });
});
