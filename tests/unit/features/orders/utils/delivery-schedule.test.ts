import {
  getDeliveryDueDateWarning,
  resolveDeliveryDueDate,
} from "@/features/orders/utils/delivery-schedule";

describe("resolveDeliveryDueDate", () => {
  // 2099-01-07 is a Wednesday.
  it("keeps a date on the branch schedule", () => {
    const result = resolveDeliveryDueDate("2099-01-07", { days: ["Wed"] });
    expect(result.dueDate?.toISOString().slice(0, 10)).toBe("2099-01-07");
    expect(result.rescheduled).toBe(false);
  });

  it("moves to the next delivery day without losing a day to UTC", () => {
    const result = resolveDeliveryDueDate("2099-01-07", { days: ["Fri"] });
    expect(result.dueDate?.toISOString().slice(0, 10)).toBe("2099-01-09");
    expect(getDeliveryDueDateWarning("2099-01-07", { days: ["Fri"] })).toContain("2099-01-09");
  });
});
