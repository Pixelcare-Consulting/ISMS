import { reportModelName } from "@/features/reports/lib/report-display";

describe("reportModelName", () => {
  it("prints the SKU code and uses the name only when that code is blank", () => {
    expect(reportModelName({ name: "Model A", skuCode: "SKU-A" })).toBe("SKU-A");
    expect(reportModelName({ name: "Model A", skuCode: "  " })).toBe("Model A");
    expect(reportModelName({ name: "  ", skuCode: "" })).toBe("");
    expect(reportModelName(null)).toBe("");
  });
});
