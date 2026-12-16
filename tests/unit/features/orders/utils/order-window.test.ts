import { checkOrderingAllowed } from "@/features/orders/utils/order-window";

// Wednesday 10:00 AM in Manila.
const WED_10AM = new Date("2026-12-16T02:00:00Z");
// Sunday 10:00 AM in Manila.
const SUN_10AM = new Date("2026-12-20T02:00:00Z");

const timeLock = {
  globalLockedWeekdays: [0],
  dailyLockEnabled: true,
  dailyLockStartMinutes: 9 * 60,
  dailyLockEndMinutes: 12 * 60,
  lockAppliesToOrderTypes: ["manual" as const, "special" as const],
};

describe("company ordering locks", () => {
  it("blocks creating an order during the daily time lock", () => {
    expect(
      checkOrderingAllowed({
        action: "create",
        orderType: "manual",
        now: WED_10AM,
        policy: timeLock,
        schedule: null,
      }),
    ).toBe("Manual orders cannot be created or submitted between 9:00 AM and 12:00 PM (company ordering policy).");
  });

  it("lets approvals (including SP) go through during the daily time lock", () => {
    expect(
      checkOrderingAllowed({
        action: "approve",
        orderType: "special",
        now: WED_10AM,
        policy: timeLock,
        schedule: null,
      }),
    ).toBeNull();
  });

  it("blocks creating on a locked weekday but still lets approvals through", () => {
    expect(
      checkOrderingAllowed({
        action: "create",
        orderType: "manual",
        now: SUN_10AM,
        policy: timeLock,
        schedule: null,
      }),
    ).toContain("cannot be created or submitted on Sunday");
    expect(
      checkOrderingAllowed({
        action: "approve",
        orderType: "manual",
        now: SUN_10AM,
        policy: timeLock,
        schedule: null,
      }),
    ).toBeNull();
  });
});
