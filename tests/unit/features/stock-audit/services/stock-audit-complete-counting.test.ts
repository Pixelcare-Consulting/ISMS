const mockFindSession = jest.fn();
const mockFindInTransit = jest.fn();
const mockCompleteTx = jest.fn();

jest.mock("@/lib/database/client", () => ({ prisma: {} }));
jest.mock("@/features/audit/services/audit.service", () => ({
  auditService: { log: jest.fn(), logMany: jest.fn() },
}));
jest.mock("@/features/inventory/services/serial-placement", () => ({}));
jest.mock("@/features/aors/services/aor.service", () => ({ aorService: {} }));
jest.mock("@/features/reason-status/repositories/reason-status.repository", () => ({
  reasonStatusRepository: {},
}));
jest.mock("@/features/stock-audit/repositories/stock-audit.repository", () => ({
  stockAuditRepository: {
    findSessionById: (...args: unknown[]) => mockFindSession(...args),
    findInTransitLineIds: (...args: unknown[]) => mockFindInTransit(...args),
    completeCountingTx: (...args: unknown[]) => mockCompleteTx(...args),
  },
}));

import { stockAuditService } from "@/features/stock-audit/services/stock-audit.service";

const session = (lineIds: string[]) => ({
  id: "s1",
  sessionNo: "CNT-1",
  status: "in_progress",
  branchId: "b1",
  variances: [],
  lines: lineIds.map((id) => ({ id, status: "pending", expectedInCount: true })),
});

describe("stockAuditService.completeCounting with in-transit units", () => {
  beforeEach(() => jest.clearAllMocks());

  it("tags uncounted DIT units instead of opening missing variances", async () => {
    mockFindSession.mockResolvedValue(session(["stk", "dit"]));
    mockFindInTransit.mockResolvedValue(["dit"]);
    await stockAuditService.completeCounting("t1", "u1", "s1");
    expect(mockFindInTransit).toHaveBeenCalledWith("b1", ["stk", "dit"]);
    expect(mockCompleteTx).toHaveBeenCalledWith(
      "t1", "s1", ["stk"], [], ["dit"], "variances_under_investigation",
    );
  });

  it("finishes with no variances when only DIT units were not counted", async () => {
    mockFindSession.mockResolvedValue(session(["dit"]));
    mockFindInTransit.mockResolvedValue(["dit"]);
    await stockAuditService.completeCounting("t1", "u1", "s1");
    expect(mockCompleteTx).toHaveBeenCalledWith("t1", "s1", [], [], ["dit"], "counting_complete");
  });
});
