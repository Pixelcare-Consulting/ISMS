import { branchQuotaTemplateFilterSchema } from "@/features/branch-quotas/schemas/branch-quota-import.schema";

describe("branchQuotaTemplateFilterSchema", () => {
  it("treats an empty filter as no filter", () => {
    expect(branchQuotaTemplateFilterSchema.parse({})).toEqual({
      branchIds: [],
      brandIds: [],
      monthFrom: undefined,
      monthTo: undefined,
    });
  });

  it("treats blank month inputs as no bound", () => {
    const parsed = branchQuotaTemplateFilterSchema.parse({ monthFrom: "", monthTo: " " });
    expect(parsed.monthFrom).toBeUndefined();
    expect(parsed.monthTo).toBeUndefined();
  });

  it("keeps the selected branches, brands and months", () => {
    expect(
      branchQuotaTemplateFilterSchema.parse({
        branchIds: ["b1"],
        brandIds: ["br1", "br2"],
        monthFrom: "2026-11",
        monthTo: "2027-01",
      }),
    ).toEqual({
      branchIds: ["b1"],
      brandIds: ["br1", "br2"],
      monthFrom: "2026-11",
      monthTo: "2027-01",
    });
  });

  it("accepts a single-month range", () => {
    expect(
      branchQuotaTemplateFilterSchema.safeParse({ monthFrom: "2026-12", monthTo: "2026-12" })
        .success,
    ).toBe(true);
  });

  it.each(["2026-13", "2026-1", "12-2026", "2026-12-01"])("rejects month %s", (month) => {
    expect(branchQuotaTemplateFilterSchema.safeParse({ monthFrom: month }).success).toBe(false);
  });

  it("rejects a range that ends before it starts", () => {
    const result = branchQuotaTemplateFilterSchema.safeParse({
      monthFrom: "2027-02",
      monthTo: "2027-01",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Month from must be on or before Month to.");
  });

  it("rejects blank ids", () => {
    expect(branchQuotaTemplateFilterSchema.safeParse({ branchIds: [""] }).success).toBe(false);
  });
});
