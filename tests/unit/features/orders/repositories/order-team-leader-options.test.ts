jest.mock("@/lib/database/client", () => ({
  prisma: {
    user: { findMany: jest.fn() },
    aor: { findMany: jest.fn() },
    branch: { findMany: jest.fn() },
  },
}));

import { aorRepository } from "@/features/aors/repositories/aor.repository";
import { orderRepository } from "@/features/orders/repositories/order.repository";
import { prisma } from "@/lib/database/client";

const findUsers = prisma.user.findMany as jest.Mock;
const findAors = prisma.aor.findMany as jest.Mock;
const findBranches = prisma.branch.findMany as jest.Mock;

const manualQueueOrder = {
  tenantId: "tenant-1",
  orderType: "manual",
  status: { in: ["pending_tl", "pending_sp"] },
};

function teamLeaderWhere(orderWhere: Record<string, unknown>) {
  const branchWithQueueOrder = {
    tenantId: "tenant-1",
    branchOrders: { some: orderWhere },
  };
  return {
    where: {
      tenantId: "tenant-1",
      deletedAt: null,
      disabledAt: null,
      userRoles: {
        some: {
          role: {
            tenantId: "tenant-1",
            deletedAt: null,
            OR: [
              { slug: "tl" },
              { name: { contains: "team leader", mode: "insensitive" } },
              {
                slug: { notIn: ["super_admin", "tenant_admin"] },
                rolePermissions: {
                  some: { permission: { slug: "orders.auto_replenish.approve_tl" } },
                },
              },
            ],
          },
        },
      },
      OR: [
        {
          aors: {
            some: {
              tenantId: "tenant-1",
              status: "active",
              branch: branchWithQueueOrder,
            },
          },
        },
        {
          aors: {
            some: {
              tenantId: "tenant-1",
              status: "active",
              dealerId: { not: null },
              dealer: {
                branches: {
                  some: {
                    ...branchWithQueueOrder,
                    deletedAt: null,
                    status: "active",
                  },
                },
              },
            },
          },
        },
      ],
    },
    select: { id: true, name: true, email: true },
    orderBy: [{ name: "asc" }, { email: "asc" }],
  };
}

describe("orderRepository.listTeamLeaderOptions", () => {
  beforeEach(() => {
    findUsers.mockReset();
    findUsers.mockResolvedValue([
      { id: "tl-maria", name: "Maria Santos", email: "maria@example.com" },
    ]);
  });

  it("lists Team Leader role users whose branch or dealer AOR covers a branch with an order in this queue", async () => {
    await expect(
      orderRepository.listTeamLeaderOptions("tenant-1", {
        orderType: "manual",
        statuses: ["pending_tl", "pending_sp"],
      }),
    ).resolves.toEqual([
      { id: "tl-maria", name: "Maria Santos", email: "maria@example.com" },
    ]);

    expect(findUsers).toHaveBeenCalledWith(teamLeaderWhere(manualQueueOrder));
  });

  it("limits Manual and Special names to the same type scopes as that queue", async () => {
    const typeScopes = [
      { orderType: "manual" as const, statuses: ["draft" as const, "pending_tl" as const] },
      {
        orderType: "special" as const,
        statuses: ["pending_sp" as const],
        createdById: "user-1",
      },
    ];

    await orderRepository.listTeamLeaderOptions("tenant-1", { typeScopes });

    expect(findUsers).toHaveBeenCalledWith(
      teamLeaderWhere({
        tenantId: "tenant-1",
        OR: [
          { orderType: "manual", status: { in: ["draft", "pending_tl"] } },
          { orderType: "special", status: { in: ["pending_sp"] }, createdById: "user-1" },
        ],
      }),
    );
  });
});

describe("aorRepository.listOrderCoverageBranchIds", () => {
  beforeEach(() => {
    findAors.mockReset();
    findBranches.mockReset();
  });

  it("unions direct branch AORs with the active branches of dealer AORs", async () => {
    findAors.mockResolvedValue([
      { branchId: "branch-direct", dealerId: null },
      { branchId: null, dealerId: "dealer-1" },
      { branchId: "branch-shared", dealerId: "dealer-1" },
    ]);
    findBranches.mockResolvedValue([{ id: "branch-dealer" }, { id: "branch-shared" }]);

    await expect(aorRepository.listOrderCoverageBranchIds("tenant-1", "tl-maria")).resolves.toEqual([
      "branch-direct",
      "branch-shared",
      "branch-dealer",
    ]);

    expect(findAors).toHaveBeenCalledWith({
      where: {
        tenantId: "tenant-1",
        userId: "tl-maria",
        status: "active",
        OR: [{ branchId: { not: null } }, { dealerId: { not: null } }],
      },
      select: { branchId: true, dealerId: true },
    });
    expect(findBranches).toHaveBeenCalledWith({
      where: {
        tenantId: "tenant-1",
        dealerId: { in: ["dealer-1"] },
        deletedAt: null,
        status: "active",
      },
      select: { id: true },
    });
  });

  it("does not look up branches when the user has no dealer AOR", async () => {
    findAors.mockResolvedValue([{ branchId: "branch-direct", dealerId: null }]);

    await expect(aorRepository.listOrderCoverageBranchIds("tenant-1", "tl-maria")).resolves.toEqual([
      "branch-direct",
    ]);
    expect(findBranches).not.toHaveBeenCalled();
  });
});
