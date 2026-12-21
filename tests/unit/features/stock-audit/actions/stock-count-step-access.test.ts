let mockPermissions: string[] = [];

jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/auth/permissions", () => ({
  requireAuth: jest.fn(async () => ({
    user: { id: "u1", tenantId: "t1", permissions: mockPermissions },
  })),
  requirePermission: jest.fn(),
  hasPermission: (permissions: string[] | undefined, slug: string) =>
    permissions?.includes(slug) ?? false,
}));
jest.mock("@/features/aors/services/aor.service", () => ({
  aorService: { getBranchIdsForUser: jest.fn(async () => ["b1"]) },
}));
jest.mock("@/features/branches/repositories/branch.repository", () => ({
  branchRepository: { listByTenant: jest.fn() },
}));
jest.mock("@/features/stock-audit/repositories/stock-audit.repository", () => ({
  stockAuditRepository: { findSessionBranchId: jest.fn(), findVariance: jest.fn() },
}));
jest.mock("@/features/stock-audit/services/stock-audit.service", () => ({
  stockAuditService: {
    createSession: jest.fn(async () => ({ id: "s1" })),
    startCounting: jest.fn(),
    completeCounting: jest.fn(),
    recountLine: jest.fn(),
    rejectVariance: jest.fn(),
    postDifferences: jest.fn(async () => ({ postedCount: 1 })),
  },
}));

import {
  completeStockCountAction,
  createStockCountSessionAction,
  postStockCountDifferencesAction,
  recountStockCountLineAction,
  rejectStockVarianceAction,
  startStockCountAction,
} from "@/features/stock-audit/actions/stock-audit.actions";
import { STOCK_COUNT_PERMISSION_MESSAGE } from "@/features/stock-audit/constants/stock-count-permissions";
import { stockAuditRepository } from "@/features/stock-audit/repositories/stock-audit.repository";
import { stockAuditService } from "@/features/stock-audit/services/stock-audit.service";

const SCAN = "inventory.monthly_sir.scan_serials";
const APPROVE = "inventory.monthly_sir.approve";
const RECOUNT = "inventory.monthly_sir.recount";
const MANAGE = "inventory.manage";
const denied = { error: STOCK_COUNT_PERMISSION_MESSAGE };
const outsideArea = { error: "Branch is outside your area of responsibility" };

function sessionAt(branchId: string | null) {
  (stockAuditRepository.findSessionBranchId as jest.Mock).mockResolvedValue(branchId);
  (stockAuditRepository.findVariance as jest.Mock).mockResolvedValue(
    branchId ? { session: { branchId } } : null,
  );
}

describe("P-Count session button permissions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionAt("b1");
  });

  it("lets Scan serials count but not post", async () => {
    mockPermissions = ["inventory.view", SCAN];
    expect(await startStockCountAction("s1")).toEqual({ success: true });
    expect(await completeStockCountAction("s1")).toEqual({ success: true });
    expect(await postStockCountDifferencesAction("s1")).toEqual(denied);
    expect(await rejectStockVarianceAction("v1")).toEqual(denied);
    expect(stockAuditService.postDifferences).not.toHaveBeenCalled();
  });

  it("lets Approve post differences without Manage", async () => {
    mockPermissions = ["inventory.view", APPROVE];
    expect(await postStockCountDifferencesAction("s1")).toMatchObject({ success: true });
    expect(await rejectStockVarianceAction("v1")).toEqual({ success: true });
    expect(await startStockCountAction("s1")).toEqual(denied);
  });

  it("does not let Generate variance or View post differences", async () => {
    mockPermissions = [
      "inventory.view",
      "inventory.monthly_sir.view",
      "inventory.monthly_sir.generate_variance",
    ];
    expect(await postStockCountDifferencesAction("s1")).toEqual(denied);
  });

  it("limits Monthly SIR checkboxes to the person's branches", async () => {
    mockPermissions = [SCAN, APPROVE, RECOUNT];
    sessionAt("b2");
    expect(await startStockCountAction("s1")).toEqual(outsideArea);
    expect(await postStockCountDifferencesAction("s1")).toEqual(outsideArea);
    expect(await rejectStockVarianceAction("v1")).toEqual(outsideArea);
    expect(await recountStockCountLineAction("s1", "l1")).toEqual(outsideArea);
    sessionAt(null);
    expect(await postStockCountDifferencesAction("s1")).toEqual({
      error: "Count session not found",
    });
  });

  it("keeps Manage working as before, with Recount on its own checkbox", async () => {
    mockPermissions = [MANAGE];
    sessionAt("b2");
    expect(await startStockCountAction("s1")).toEqual({ success: true });
    expect(await postStockCountDifferencesAction("s1")).toMatchObject({ success: true });
    expect(await recountStockCountLineAction("s1", "l1")).toEqual(denied);
    mockPermissions = [RECOUNT];
    sessionAt("b1");
    expect(await recountStockCountLineAction("s1", "l1")).toEqual({ success: true });
  });

  it("keeps opening a session outside Monthly SIR on Manage", async () => {
    mockPermissions = [SCAN, APPROVE];
    expect(await createStockCountSessionAction({ branchId: "b1" })).toEqual(denied);
    mockPermissions = [MANAGE];
    expect(await createStockCountSessionAction({ branchId: "b1" })).toMatchObject({
      success: true,
    });
  });
});
