import {
  assertPcountUploadKindAllowed,
  assertPsPcountUploadAllowed,
  isPsPcountUploadDay,
  PCOUNT_EXTRA_COUNT_MESSAGE,
  pcountMonthWindows,
  PS_PCOUNT_UPLOAD_CLOSED_MESSAGE,
  resolvePcountAllowanceRole,
  resolvePcountUploadAllowance,
  resolvePcountUploadKindAccess,
  type PcountAllowanceRole,
} from "@/features/monthly-sir/lib/pcount-upload-allowance";

/** Build a UTC instant that is `day` of `month`/`year` at noon Asia/Manila. */
function manilaNoon(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day, 4, 0, 0, 0)); // UTC+8 noon
}

describe("resolvePcountAllowanceRole", () => {
  it("gives unlimited to inventory.manage and unrestricted admins", () => {
    expect(
      resolvePcountAllowanceRole(["inventory.manage", "inventory.monthly_sir.upload_scheduled"]),
    ).toBe("unlimited");
    expect(
      resolvePcountAllowanceRole(["inventory.view", "inventory.monthly_sir.upload_slots"], {
        unrestricted: true,
      }),
    ).toBe("unlimited");
  });

  it("maps the upload budget checkboxes when not unlimited", () => {
    const scheduled = "inventory.monthly_sir.upload_scheduled";
    const slots = "inventory.monthly_sir.upload_slots";
    expect(resolvePcountAllowanceRole(["inventory.view", scheduled])).toBe("ps");
    expect(resolvePcountAllowanceRole(["inventory.view", slots])).toBe("tl");
    expect(resolvePcountAllowanceRole(["inventory.view", scheduled, slots])).toBe("ps");
    expect(resolvePcountAllowanceRole(["inventory.view"])).toBe("none");
  });

  it("uses the free slots on a closed day when both upload checkboxes are held", () => {
    const scheduled = "inventory.monthly_sir.upload_scheduled";
    const slots = "inventory.monthly_sir.upload_slots";
    const closed = { year: 2026, month: 12, day: 21 };
    const open = { year: 2026, month: 12, day: 15 };
    expect(resolvePcountAllowanceRole([scheduled, slots], { today: closed })).toBe("tl");
    expect(resolvePcountAllowanceRole([scheduled, slots], { today: open })).toBe("ps");
    expect(resolvePcountAllowanceRole([scheduled], { today: closed })).toBe("ps");
  });

  it("ignores role slugs", () => {
    expect(resolvePcountAllowanceRole(["inventory.view", "ps", "tl"])).toBe("none");
  });
});

describe("pcountMonthWindows", () => {
  it("splits Manila month into days 1–15 and 16–end", () => {
    const h1 = pcountMonthWindows(manilaNoon(2026, 10, 10));
    expect(h1.day).toBe(10);
    expect(h1.activeHalf).toBe("h1");
    expect(h1.h1EndExclusive.getTime()).toBe(h1.h2Start.getTime());
    expect(h1.h2EndExclusive.getTime()).toBe(h1.monthEndExclusive.getTime());

    const h2 = pcountMonthWindows(manilaNoon(2026, 10, 16));
    expect(h2.day).toBe(16);
    expect(h2.activeHalf).toBe("h2");
  });
});

describe("isPsPcountUploadDay", () => {
  it("allows the 14th–16th, the last 3 days, and the 1st", () => {
    expect(isPsPcountUploadDay(2026, 10, 1)).toBe(true);
    expect(isPsPcountUploadDay(2026, 10, 13)).toBe(false);
    expect(isPsPcountUploadDay(2026, 10, 14)).toBe(true);
    expect(isPsPcountUploadDay(2026, 10, 15)).toBe(true);
    expect(isPsPcountUploadDay(2026, 10, 16)).toBe(true);
    expect(isPsPcountUploadDay(2026, 10, 17)).toBe(false);
    expect(isPsPcountUploadDay(2026, 10, 28)).toBe(false);
    expect(isPsPcountUploadDay(2026, 10, 29)).toBe(true);
    expect(isPsPcountUploadDay(2026, 10, 31)).toBe(true);

    expect(isPsPcountUploadDay(2026, 4, 27)).toBe(false);
    expect(isPsPcountUploadDay(2026, 4, 28)).toBe(true);
    expect(isPsPcountUploadDay(2026, 4, 30)).toBe(true);

    expect(isPsPcountUploadDay(2026, 2, 25)).toBe(false);
    expect(isPsPcountUploadDay(2026, 2, 26)).toBe(true);
    expect(isPsPcountUploadDay(2026, 2, 28)).toBe(true);

    expect(isPsPcountUploadDay(2028, 2, 26)).toBe(false);
    expect(isPsPcountUploadDay(2028, 2, 27)).toBe(true);
    expect(isPsPcountUploadDay(2028, 2, 29)).toBe(true);
  });
});

describe("resolvePcountUploadAllowance — TL", () => {
  it("allows direct starts up to the monthly free budget then becomes request-only", () => {
    const open = resolvePcountUploadAllowance({
      role: "tl",
      manilaDay: 12,
      tlFreeStartsInMonth: 0,
    });
    expect(open.canDirectUpload).toBe(true);
    expect(open.mustRequest).toBe(false);
    expect(open.slotsRemainingToday).toBe(1);
    expect(open.slotsRemainingMonth).toBe(1);
    expect(open.slotsTotalMonth).toBe(1);

    const exhausted = resolvePcountUploadAllowance({
      role: "tl",
      manilaDay: 28,
      tlFreeStartsInMonth: 1,
    });
    expect(exhausted.canDirectUpload).toBe(false);
    expect(exhausted.mustRequest).toBe(true);
    expect(exhausted.slotsRemainingToday).toBe(0);
    expect(exhausted.slotsRemainingMonth).toBe(0);
    expect(exhausted.message).toMatch(/request/i);
  });

  it("honors a higher tenant TL free-slot budget", () => {
    const mid = resolvePcountUploadAllowance({
      role: "tl",
      manilaDay: 5,
      tlFreeStartsInMonth: 1,
      tlMonthlyFreeSlots: 2,
    });
    expect(mid.canDirectUpload).toBe(true);
    expect(mid.slotsRemainingToday).toBe(1);
    expect(mid.slotsTotalMonth).toBe(2);
  });
});

describe("resolvePcountUploadAllowance — PS calendar", () => {
  it("allows upload on open days with no slot cap", () => {
    const mid = resolvePcountUploadAllowance({
      role: "ps",
      manilaYear: 2026,
      manilaMonth: 10,
      manilaDay: 15,
      psFreeStartsH1: 4,
      psFreeStartsH2: 4,
      psMonthlyFreeSlots: 2,
    });
    expect(mid.canDirectUpload).toBe(true);
    expect(mid.mustRequest).toBe(false);
    expect(mid.slotsRemainingToday).toBeNull();
    expect(mid.slotsTotalMonth).toBeNull();
    expect(mid.activeHalf).toBeNull();
    expect(mid.message).toMatch(/today/i);

    const first = resolvePcountUploadAllowance({
      role: "ps",
      manilaYear: 2026,
      manilaMonth: 11,
      manilaDay: 1,
    });
    expect(first.canDirectUpload).toBe(true);
    expect(first.message).toMatch(/previous month/i);

    const monthEnd = resolvePcountUploadAllowance({
      role: "ps",
      manilaYear: 2026,
      manilaMonth: 10,
      manilaDay: 30,
    });
    expect(monthEnd.canDirectUpload).toBe(true);
  });

  it("blocks every other day, including when a request would already be approved", () => {
    const closed = resolvePcountUploadAllowance({
      role: "ps",
      manilaYear: 2026,
      manilaMonth: 10,
      manilaDay: 10,
      psFreeStartsH1: 0,
    });
    expect(closed.canDirectUpload).toBe(false);
    expect(closed.mustRequest).toBe(true);
    expect(closed.message).toBe(PS_PCOUNT_UPLOAD_CLOSED_MESSAGE);

    expect(() =>
      assertPsPcountUploadAllowed({
        role: "ps",
        year: 2026,
        month: 10,
        day: 10,
      }),
    ).toThrow(PS_PCOUNT_UPLOAD_CLOSED_MESSAGE);
    expect(() =>
      assertPsPcountUploadAllowed({
        role: "tl",
        year: 2026,
        month: 10,
        day: 10,
      }),
    ).not.toThrow();
    expect(() =>
      assertPsPcountUploadAllowed({
        role: "unlimited",
        year: 2026,
        month: 10,
        day: 2,
      }),
    ).not.toThrow();
  });
});

describe("one approved count per account per branch per month", () => {
  const roles = ["tl", "ps", "unlimited"] as const satisfies readonly PcountAllowanceRole[];

  it("allows the first start", () => {
    for (const role of roles) {
      const allowance = resolvePcountUploadAllowance({
        role,
        manilaYear: 2026,
        manilaMonth: 10,
        manilaDay: 15,
        approvedInMonth: 0,
        tlFreeStartsInMonth: 0,
      });
      expect(allowance.canDirectUpload).toBe(true);
      expect(allowance.mustRequest).toBe(false);
    }
  });

  it("does not direct-upload a second start by the same account", () => {
    for (const role of roles) {
      const allowance = resolvePcountUploadAllowance({
        role,
        manilaYear: 2026,
        manilaMonth: 10,
        manilaDay: 15,
        approvedInMonth: 1,
        tlMonthlyFreeSlots: 2,
      });
      expect(allowance.canDirectUpload).toBe(false);
      expect(allowance.mustRequest).toBe(true);
      expect(allowance.message).toBe(PCOUNT_EXTRA_COUNT_MESSAGE);
    }
  });

  it("does not let another account's approved count block this account", () => {
    const allowance = resolvePcountUploadAllowance({
      role: "tl",
      manilaDay: 12,
      approvedInMonth: 0,
      tlFreeStartsInMonth: 0,
    });
    expect(allowance.canDirectUpload).toBe(true);
    expect(allowance.mustRequest).toBe(false);
  });

  it("stops manage and unrestricted admins after one approved count", () => {
    const first = resolvePcountUploadAllowance({
      role: "unlimited",
      manilaDay: 8,
      approvedInMonth: 0,
    });
    expect(first.unlimited).toBe(true);
    expect(first.canDirectUpload).toBe(true);

    const second = resolvePcountUploadAllowance({
      role: "unlimited",
      manilaDay: 8,
      approvedInMonth: 1,
    });
    expect(second.unlimited).toBe(false);
    expect(second.canDirectUpload).toBe(false);
    expect(second.mustRequest).toBe(true);
    expect(second.message).toBe(PCOUNT_EXTRA_COUNT_MESSAGE);
  });

  it("keeps a Product Specialist closed day closed before the monthly cap", () => {
    const closed = resolvePcountUploadAllowance({
      role: "ps",
      manilaYear: 2026,
      manilaMonth: 10,
      manilaDay: 10,
      approvedInMonth: 1,
    });
    expect(closed.canDirectUpload).toBe(false);
    expect(closed.message).toBe(PS_PCOUNT_UPLOAD_CLOSED_MESSAGE);
  });
});

describe("resolvePcountUploadAllowance — unlimited / none", () => {
  it("keeps the first manage or admin count on the direct path", () => {
    const allowance = resolvePcountUploadAllowance({
      role: "unlimited",
      manilaDay: 1,
      approvedInMonth: 0,
    });
    expect(allowance.unlimited).toBe(true);
    expect(allowance.canDirectUpload).toBe(true);
    expect(allowance.mustRequest).toBe(false);
    expect(allowance.slotsRemainingToday).toBeNull();
  });

  it("forces request-only for roles with no free slots", () => {
    const allowance = resolvePcountUploadAllowance({
      role: "none",
      manilaDay: 1,
    });
    expect(allowance.canDirectUpload).toBe(false);
    expect(allowance.mustRequest).toBe(true);
    expect(allowance.slotsTotalMonth).toBe(0);
  });
});

describe("Upload P-COUNT buttons follow only their own checkbox", () => {
  const TL = [
    "inventory.manage",
    "inventory.monthly_sir.upload",
    "inventory.monthly_sir.upload_slots",
  ];

  it("hides Scheduled when only Not Scheduled is ticked, even with Manage inventory", () => {
    expect(resolvePcountUploadKindAccess(TL)).toEqual({ scheduled: false, nonScheduled: true });
  });

  it("shows nothing without either checkbox", () => {
    expect(resolvePcountUploadKindAccess(["inventory.manage", "branches.manage"])).toEqual({
      scheduled: false,
      nonScheduled: false,
    });
  });

  it("rejects a Scheduled upload on the server for an all-branch manager without the checkbox", () => {
    expect(() =>
      assertPcountUploadKindAllowed({
        kind: "scheduled",
        permissions: TL,
        unrestricted: true,
        year: 2026,
        month: 12,
        day: 15,
      }),
    ).toThrow("You cannot use the Scheduled P-COUNT upload");
  });
});
