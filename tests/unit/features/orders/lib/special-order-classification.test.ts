import {
  refreshSpecialOrderNote,
  resolveSavedOrderType,
} from "@/features/orders/lib/special-order-classification";

describe("resolveSavedOrderType", () => {
  it("keeps Special while a line being saved is off the shelf plan", () => {
    expect(
      resolveSavedOrderType({
        orderType: "manual",
        status: "draft",
        hasOffPlanogramLine: true,
        canCreateManual: true,
      }),
    ).toBe("special");
  });

  it("returns Manual when every saved line is on the shelf plan", () => {
    expect(
      resolveSavedOrderType({
        orderType: "special",
        status: "pending_sp",
        hasOffPlanogramLine: false,
        canCreateManual: true,
      }),
    ).toBe("manual");
  });

  it("stays Special for a special-only creator when every line is on the shelf plan", () => {
    expect(
      resolveSavedOrderType({
        orderType: "special",
        status: "draft",
        hasOffPlanogramLine: false,
        canCreateManual: false,
      }),
    ).toBe("special");
  });

  it("does not change auto replenish", () => {
    expect(
      resolveSavedOrderType({
        orderType: "auto_replenish",
        status: "pending_sp",
        hasOffPlanogramLine: true,
        canCreateManual: true,
      }),
    ).toBe("auto_replenish");
  });

  it.each(["approved", "rejected", "cancelled"] as const)(
    "does not reclassify a %s order",
    (status) => {
      expect(
        resolveSavedOrderType({
          orderType: "special",
          status,
          hasOffPlanogramLine: false,
          canCreateManual: true,
        }),
      ).toBe("special");
    },
  );
});

describe("refreshSpecialOrderNote", () => {
  it("replaces the generated line with the SKUs that remain", () => {
    expect(
      refreshSpecialOrderNote(
        "Please rush\n[Special order — off-planogram: OLD-1, OLD-2]",
        ["SKU-LEFT"],
      ),
    ).toBe("Please rush\n[Special order — off-planogram: SKU-LEFT]");
  });

  it("removes the generated line when no off-planogram SKU remains", () => {
    expect(
      refreshSpecialOrderNote(
        "Please rush\n[Special order — off-planogram: OLD-1]",
        [],
      ),
    ).toBe("Please rush");
  });

  it("drops a note that was only the generated line", () => {
    expect(
      refreshSpecialOrderNote("[Special order — off-planogram: OLD-1]", []),
    ).toBeNull();
  });
});
