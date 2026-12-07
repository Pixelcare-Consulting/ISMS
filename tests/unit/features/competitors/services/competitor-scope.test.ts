jest.mock("@/lib/auth/permissions", () => ({
  hasPermission: (permissions: string[] | undefined, permission: string) =>
    permissions?.includes(permission) ?? false,
}));

import {
  marketSurveyBranchWhere,
  resolveMarketSurveyBranchScope,
} from "@/features/competitors/services/competitor-scope";

describe("resolveMarketSurveyBranchScope", () => {
  it("does not treat competitors.manage as every branch", () => {
    expect(resolveMarketSurveyBranchScope(["competitors.manage"], ["b1"])).toEqual(["b1"]);
    expect(resolveMarketSurveyBranchScope(["competitors.manage", "competitors.view"], null)).toEqual(
      [],
    );
  });

  it("treats an empty area of responsibility as no rows", () => {
    expect(resolveMarketSurveyBranchScope(["competitors.view"], null)).toEqual([]);
    expect(resolveMarketSurveyBranchScope(undefined, [])).toEqual([]);
    expect(marketSurveyBranchWhere([])).toEqual({ branchId: { in: [] } });
  });

  it("lets branches.manage see every branch", () => {
    expect(resolveMarketSurveyBranchScope(["branches.manage"], null)).toBeNull();
    expect(
      resolveMarketSurveyBranchScope(["branches.manage", "competitors.manage"], ["b1"]),
    ).toBeNull();
    expect(marketSurveyBranchWhere(null)).toEqual({});
  });
});
