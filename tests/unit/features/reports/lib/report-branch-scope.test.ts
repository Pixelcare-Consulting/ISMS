jest.mock("@/lib/auth/permissions", () => ({
  hasPermission: (permissions: string[] | undefined, permission: string) => permissions?.includes(permission) ?? false,
}));
jest.mock("@/lib/aor/scope", () => ({ getUserBranchIds: jest.fn() }));
jest.mock("@/features/branches/services/branch.service", () => ({
  branchService: { listBranches: jest.fn() },
}));

import { branchService } from "@/features/branches/services/branch.service";
import {
  narrowBranchScope,
  narrowDealerScope,
  narrowReportScope,
  resolveReportBranchScope,
} from "@/features/reports/lib/report-branch-scope";
import { getUserBranchIds } from "@/lib/aor/scope";

const aor = getUserBranchIds as jest.Mock;
const viewer = (permissions: string[]) => ({ tenantId: "t1", userId: "u1", permissions });

describe("resolveReportBranchScope", () => {
  it("gives branch managers every branch, ignoring their AOR", async () => {
    aor.mockResolvedValue(["b1"]);
    await expect(resolveReportBranchScope(viewer(["reports.view", "branches.manage"]), "NO_BRANCHES")).resolves.toBeUndefined();
    expect(aor).not.toHaveBeenCalled();
  });

  it("gives order approvers every branch", async () => {
    await expect(resolveReportBranchScope(viewer(["orders.manual.approve_sp"]), "NO_BRANCHES")).resolves.toBeUndefined();
  });

  it("ignores the hidden old per-type order Approve", async () => {
    aor.mockResolvedValue(["b1"]);
    await expect(resolveReportBranchScope(viewer(["orders.manual.approve"]), "NO_BRANCHES")).resolves.toEqual(["b1"]);
  });

  it("ignores the hidden legacy orders.approve slug", async () => {
    aor.mockResolvedValue(["b1"]);
    await expect(resolveReportBranchScope(viewer(["orders.approve"]), "NO_BRANCHES")).resolves.toEqual(["b1"]);
  });

  it("limits everyone else to their AOR branches", async () => {
    aor.mockResolvedValue(["b1", "b2"]);
    await expect(resolveReportBranchScope(viewer(["reports.view"]), "NO_BRANCHES")).resolves.toEqual(["b1", "b2"]);
  });

  it("applies the report's fallback when the viewer has no branch AOR", async () => {
    aor.mockResolvedValue(null);
    await expect(resolveReportBranchScope(viewer(["reports.view"]), "NO_BRANCHES")).resolves.toEqual([]);
    await expect(resolveReportBranchScope(viewer(["inventory.view"]), "ALL_BRANCHES")).resolves.toBeUndefined();
  });

  it("treats AOR rows without branches (warehouse-only) as no branch AOR", async () => {
    aor.mockResolvedValue([]);
    await expect(resolveReportBranchScope(viewer(["reports.view"]), "NO_BRANCHES")).resolves.toEqual([]);
  });
});

describe("narrowBranchScope", () => {
  it("keeps the scope when no branch is requested", () => {
    expect(narrowBranchScope(["b1"], undefined)).toEqual(["b1"]);
    expect(narrowBranchScope(undefined, undefined)).toBeUndefined();
  });

  it("narrows to a requested branch inside the scope, or any branch when unrestricted", () => {
    expect(narrowBranchScope(["b1", "b2"], "b2")).toEqual(["b2"]);
    expect(narrowBranchScope(undefined, "b9")).toEqual(["b9"]);
  });

  it("rejects a branch outside the scope", () => {
    expect(narrowBranchScope(["b1"], "b2")).toBeNull();
    expect(narrowBranchScope([], "b1")).toBeNull();
  });
});

const branchRefs = [
  { id: "b1", dealerId: "d1" },
  { id: "b2", dealerId: "d1" },
  { id: "b3", dealerId: "d2" },
  { id: "b4", dealerId: null },
];

describe("narrowDealerScope", () => {
  it("keeps the scope when no dealer is picked", () => {
    expect(narrowDealerScope(["b1"], branchRefs, undefined)).toEqual(["b1"]);
    expect(narrowDealerScope(undefined, branchRefs, undefined)).toBeUndefined();
  });

  it("narrows to the dealer's branches inside the scope", () => {
    expect(narrowDealerScope(undefined, branchRefs, "d1")).toEqual(["b1", "b2"]);
    expect(narrowDealerScope(["b2", "b3"], branchRefs, "d1")).toEqual(["b2"]);
  });

  it("rejects a dealer with no branch inside the scope", () => {
    expect(narrowDealerScope(["b3"], branchRefs, "d1")).toBeNull();
    expect(narrowDealerScope(undefined, branchRefs, "d9")).toBeNull();
  });
});

describe("narrowReportScope", () => {
  const listBranches = branchService.listBranches as jest.Mock;

  beforeEach(() => {
    listBranches.mockReset();
    listBranches.mockResolvedValue(
      branchRefs.map((ref) => ({ id: ref.id, dealer: ref.dealerId ? { id: ref.dealerId } : null })),
    );
  });

  it("skips loading branches when no dealer is picked", async () => {
    await expect(narrowReportScope("t1", ["b1", "b2"], { branchId: "b2" })).resolves.toEqual(["b2"]);
    expect(listBranches).not.toHaveBeenCalled();
  });

  it("narrows by dealer, then by branch", async () => {
    await expect(narrowReportScope("t1", undefined, { dealerId: "d1" })).resolves.toEqual(["b1", "b2"]);
    await expect(narrowReportScope("t1", undefined, { dealerId: "d1", branchId: "b2" })).resolves.toEqual(["b2"]);
  });

  it("rejects a branch that is not the dealer's, or a dealer outside the scope", async () => {
    await expect(narrowReportScope("t1", undefined, { dealerId: "d1", branchId: "b3" })).resolves.toBeNull();
    await expect(narrowReportScope("t1", ["b3"], { dealerId: "d1" })).resolves.toBeNull();
  });
});
