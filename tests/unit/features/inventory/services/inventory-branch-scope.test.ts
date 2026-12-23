import { branchRepository } from "@/features/branches/repositories/branch.repository";
import { inventoryRepository } from "@/features/inventory/repositories/inventory.repository";
import { inventoryService } from "@/features/inventory/services/inventory.service";
import { prisma } from "@/lib/database/client";

jest.mock("@/lib/database/client", () => ({
  prisma: { branch: { findMany: jest.fn() }, aor: { findMany: jest.fn() } },
}));

jest.mock("@/lib/auth/permissions", () => ({ hasPermission: () => false }));

describe("inventory branch scope", () => {
  beforeEach(() => {
    jest.spyOn(inventoryRepository, "countStockUnits").mockResolvedValue(4);
  });

  it("reads only the ids of live branches for an unrestricted user", async () => {
    jest.mocked(prisma.branch.findMany).mockResolvedValue([{ id: "b1" }, { id: "b2" }] as never);
    const fullList = jest.spyOn(branchRepository, "listByTenant");

    await expect(inventoryService.countStkForUser("t1", "u1", true)).resolves.toBe(4);

    expect(prisma.branch.findMany).toHaveBeenCalledWith({
      where: { tenantId: "t1", deletedAt: null },
      select: { id: true },
    });
    expect(fullList).not.toHaveBeenCalled();
    expect(inventoryRepository.countStockUnits).toHaveBeenCalledWith("t1", ["b1", "b2"]);
  });

  it("keeps a restricted user on their assigned branches", async () => {
    jest.mocked(prisma.aor.findMany).mockResolvedValue([{ branchId: "b2" }] as never);

    await inventoryService.countStkForUser("t1", "u1", false);

    expect(prisma.branch.findMany).not.toHaveBeenCalled();
    expect(inventoryRepository.countStockUnits).toHaveBeenCalledWith("t1", ["b2"]);
  });
});
