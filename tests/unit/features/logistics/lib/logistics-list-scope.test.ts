jest.mock("@/features/aors/repositories/aor.repository", () => ({ aorRepository: {} }));
jest.mock("@/lib/auth/permissions", () => ({ hasPermission: () => false }));

import {
  deliveryListWhere,
  pulloutListWhere,
} from "@/features/logistics/lib/logistics-list-scope";

describe("deliveryListWhere", () => {
  it("does not filter when the person has no scope", () => {
    expect(deliveryListWhere(null)).toEqual({});
  });

  it("matches the destination branch or the source warehouse", () => {
    expect(deliveryListWhere({ branchIds: ["b1"], warehouseIds: ["w1"] })).toEqual({
      OR: [{ branchId: { in: ["b1"] } }, { sourceWarehouseId: { in: ["w1"] } }],
    });
  });
});

describe("pulloutListWhere", () => {
  it("does not filter when the person has no scope", () => {
    expect(pulloutListWhere(null)).toEqual({});
  });

  it("limits to the AOR branches", () => {
    expect(pulloutListWhere(["b1"])).toEqual({ branchId: { in: ["b1"] } });
  });
});
