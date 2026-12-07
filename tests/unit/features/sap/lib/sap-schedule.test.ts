import {
  describeSchedule,
  isRunInProgress,
  isScheduleDue,
  latestDailySlot,
  nextDailySlot,
  nextScheduledRun,
  type SapScheduleRunState,
  type SapScheduleSettings,
} from "@/features/sap/lib/sap-schedule";

/** "2026-12-07T10:00" Manila → the UTC instant. */
function manila(local: string): Date {
  return new Date(`${local}:00+08:00`);
}

const idle: SapScheduleRunState = { lastStartedAt: null, lastFinishedAt: null, continuing: false };
const every10: SapScheduleSettings = { enabled: true, mode: "INTERVAL", intervalMinutes: 10, dailyTimes: [] };
const tenAndTen: SapScheduleSettings = {
  enabled: true,
  mode: "DAILY_TIMES",
  intervalMinutes: 720,
  dailyTimes: [1320, 600],
};

function ran(startedAt: Date, finishedAt: Date | null = new Date(startedAt.getTime() + 5_000)): SapScheduleRunState {
  return { lastStartedAt: startedAt, lastFinishedAt: finishedAt, continuing: false };
}

describe("daily slots (Asia/Manila)", () => {
  it("finds today's latest slot, or yesterday's before the first one", () => {
    expect(latestDailySlot([600, 1320], manila("2026-12-07T10:05"))).toEqual(manila("2026-12-07T10:00"));
    expect(latestDailySlot([600, 1320], manila("2026-12-07T23:59"))).toEqual(manila("2026-12-07T22:00"));
    expect(latestDailySlot([600, 1320], manila("2026-12-07T09:59"))).toEqual(manila("2026-12-06T22:00"));
  });

  it("treats Manila midnight correctly although it is 16:00 UTC the day before", () => {
    expect(latestDailySlot([0], manila("2026-12-07T00:30"))).toEqual(manila("2026-12-07T00:00"));
    expect(nextDailySlot([0], manila("2026-12-07T00:30"))).toEqual(manila("2026-12-08T00:00"));
  });

  it("gives the next slot, rolling to tomorrow after the last", () => {
    expect(nextDailySlot([600, 1320], manila("2026-12-07T10:00"))).toEqual(manila("2026-12-07T22:00"));
    expect(nextDailySlot([600, 1320], manila("2026-12-07T22:30"))).toEqual(manila("2026-12-08T10:00"));
    expect(nextDailySlot([], manila("2026-12-07T22:30"))).toBeNull();
  });
});

describe("isScheduleDue", () => {
  it("never runs a job that is off", () => {
    expect(isScheduleDue({ ...every10, enabled: false }, idle, new Date())).toBe(false);
  });

  it("runs an interval job on its first tick, then once the interval has passed", () => {
    const start = manila("2026-12-07T10:00");
    expect(isScheduleDue(every10, idle, start)).toBe(true);
    expect(isScheduleDue(every10, ran(start), manila("2026-12-07T10:05"))).toBe(false);
    expect(isScheduleDue(every10, ran(start), manila("2026-12-07T10:10"))).toBe(true);
  });

  it("tolerates a tick landing a few seconds early, so 10 min does not drift to 11", () => {
    const start = manila("2026-12-07T10:00");
    expect(isScheduleDue(every10, ran(start), new Date(start.getTime() + 600_000 - 2_000))).toBe(true);
  });

  it("runs a daily time within the grace window, once", () => {
    expect(isScheduleDue(tenAndTen, idle, manila("2026-12-07T10:01"))).toBe(true);
    expect(isScheduleDue(tenAndTen, ran(manila("2026-12-07T10:01")), manila("2026-12-07T10:02"))).toBe(false);
    expect(isScheduleDue(tenAndTen, ran(manila("2026-12-07T10:01")), manila("2026-12-07T22:00"))).toBe(true);
  });

  it("skips a missed daily time instead of catching up", () => {
    const yesterday = ran(manila("2026-12-06T22:00"));
    expect(isScheduleDue(tenAndTen, yesterday, manila("2026-12-07T10:16"))).toBe(false);
    expect(isScheduleDue(tenAndTen, yesterday, manila("2026-12-07T15:00"))).toBe(false);
  });

  it("does not start while a run is in progress, but retakes one that died", () => {
    const start = manila("2026-12-07T10:00");
    const running = ran(start, null);
    expect(isRunInProgress(running, manila("2026-12-07T10:05"))).toBe(true);
    expect(isScheduleDue(every10, running, manila("2026-12-07T10:10"))).toBe(false);
    expect(isScheduleDue(every10, running, manila("2026-12-07T10:16"))).toBe(true);
  });

  it("keeps going on every tick while a run carries on, whatever the mode", () => {
    const state = { ...ran(manila("2026-12-07T10:00")), continuing: true };
    expect(isScheduleDue(tenAndTen, state, manila("2026-12-07T10:02"))).toBe(true);
    expect(isScheduleDue({ ...tenAndTen, enabled: false }, state, manila("2026-12-07T10:02"))).toBe(false);
  });
});

describe("nextScheduledRun / describeSchedule", () => {
  it("projects the next run per mode", () => {
    const now = manila("2026-12-07T10:03");
    expect(nextScheduledRun(every10, ran(manila("2026-12-07T10:00")), now)).toEqual(manila("2026-12-07T10:10"));
    expect(nextScheduledRun(every10, idle, now)).toEqual(now);
    expect(nextScheduledRun(tenAndTen, idle, now)).toEqual(manila("2026-12-07T22:00"));
    expect(nextScheduledRun({ ...tenAndTen, enabled: false }, idle, now)).toBeNull();
  });

  it("words the schedule", () => {
    expect(describeSchedule(every10)).toBe("Every 10 min");
    expect(describeSchedule({ ...every10, intervalMinutes: 90 })).toBe("Every 1 hr 30 min");
    expect(describeSchedule(tenAndTen)).toBe("At 10:00 AM and 10:00 PM");
    expect(describeSchedule({ ...tenAndTen, dailyTimes: [0, 600, 1320] })).toBe("At 12:00 AM, 10:00 AM and 10:00 PM");
    expect(describeSchedule({ ...every10, enabled: false })).toBe("Off");
  });
});
