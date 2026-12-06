import {
  lineEditOrderType,
  orderLinesChanged,
  refreshSpecialOrderNote,
  resolveSavedOrderType,
} from "@/features/orders/lib/special-order-classification";

describe("resolveSavedOrderType", () => {
  it("keeps Special while a line being saved is off the shelf plan", () => {
    expect(
      resolveSavedOrderType({
        orderType: "manual",
        status: "draft",
        hasSpecialLine: true,
        canCreateManual: true,
      }),
    ).toBe("special");
  });

  it("returns Manual when every saved line is on the shelf plan", () => {
    expect(
      resolveSavedOrderType({
        orderType: "special",
        status: "pending_sp",
        hasSpecialLine: false,
        canCreateManual: true,
      }),
    ).toBe("manual");
  });

  it("stays Special for a special-only creator when every line is on the shelf plan", () => {
    expect(
      resolveSavedOrderType({
        orderType: "special",
        status: "draft",
        hasSpecialLine: false,
        canCreateManual: false,
      }),
    ).toBe("special");
  });

  it("makes a Manual order edited while Pending SP Special, even on the shelf plan", () => {
    expect(
      resolveSavedOrderType({
        orderType: "manual",
        status: "pending_sp",
        hasSpecialLine: false,
        editedWhilePending: true,
        canCreateManual: true,
      }),
    ).toBe("special");
  });

  it("keeps a Special order Special after a Pending SP edit", () => {
    expect(
      resolveSavedOrderType({
        orderType: "special",
        status: "pending_sp",
        hasSpecialLine: false,
        editedWhilePending: true,
        canCreateManual: true,
      }),
    ).toBe("special");
  });

  it("does not change auto replenish", () => {
    expect(
      resolveSavedOrderType({
        orderType: "auto_replenish",
        status: "pending_sp",
        hasSpecialLine: true,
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
          hasSpecialLine: false,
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

describe("lineEditOrderType", () => {
  it("edits a Pending SP Manual order as Special", () => {
    expect(lineEditOrderType("manual", "pending_sp")).toBe("special");
  });

  it.each([
    ["manual", "draft"],
    ["special", "pending_sp"],
    ["auto_replenish", "pending_sp"],
  ] as const)("keeps %s at %s", (orderType, status) => {
    expect(lineEditOrderType(orderType, status)).toBe(orderType);
  });
});

describe("orderLinesChanged", () => {
  const saved = [
    { modelId: "a", quantity: 2 },
    { modelId: "b", quantity: 1 },
  ];

  it("is false for the same lines in another order", () => {
    expect(orderLinesChanged(saved, [saved[1], saved[0]])).toBe(false);
  });

  it("is true when a quantity changes", () => {
    expect(orderLinesChanged(saved, [{ modelId: "a", quantity: 3 }, saved[1]])).toBe(true);
  });

  it("is true when a line is added, removed or swapped", () => {
    expect(orderLinesChanged(saved, [...saved, { modelId: "c", quantity: 1 }])).toBe(true);
    expect(orderLinesChanged(saved, [saved[0]])).toBe(true);
    expect(orderLinesChanged(saved, [saved[0], { modelId: "c", quantity: 1 }])).toBe(true);
  });
});
