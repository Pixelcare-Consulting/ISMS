const mockFindSession = jest.fn();
const mockCompleteTx = jest.fn();
const mockLive = jest.fn(async () => new Map());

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
    findLiveLineStatuses: (...args: unknown[]) => mockLive(...(args as [])),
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
  recountedSerialNos: [] as string[],
  lines: lineIds.map((id) => ({ id, status: "pending", expectedInCount: true })),
});

const none = { inTransitIds: [], reservedIds: [], excludedIds: [] };
const live = (codes: Record<string, string>) =>
  new Map(Object.entries(codes).map(([lineId, code]) => [lineId, { id: `id-${code}`, code }]));

describe("stockAuditService.completeCounting with units that are not missing", () => {
  beforeEach(() => jest.clearAllMocks());

  it("tags uncounted DIT units instead of opening missing variances", async () => {
    mockFindSession.mockResolvedValue(session(["stk", "dit"]));
    mockLive.mockResolvedValueOnce(live({ stk: "STK", dit: "DIT" }));
    await stockAuditService.completeCounting("t1", "u1", "s1");
    expect(mockLive).toHaveBeenCalledWith("b1", ["stk", "dit"]);
    expect(mockCompleteTx).toHaveBeenCalledWith(
      "t1", "s1", ["stk"], [], { ...none, inTransitIds: ["dit"] }, "variances_under_investigation", [],
    );
  });

  it("finishes with no variances when only DIT units were not counted", async () => {
    mockFindSession.mockResolvedValue(session(["dit"]));
    mockLive.mockResolvedValueOnce(live({ dit: "DIT" }));
    await stockAuditService.completeCounting("t1", "u1", "s1");
    expect(mockCompleteTx).toHaveBeenCalledWith(
      "t1", "s1", [], [], { ...none, inTransitIds: ["dit"] }, "counting_complete", [],
    );
  });

  it("tags RSV units and drops sold and pulled-out units, with no variances", async () => {
    mockFindSession.mockResolvedValue(session(["rsv", "sld", "ofs", "fpo", "po"]));
    mockLive.mockResolvedValueOnce(
      live({ rsv: "RSV", sld: "SLD", ofs: "OFS", fpo: "FPO", po: "PO" }),
    );
    await stockAuditService.completeCounting("t1", "u1", "s1");
    expect(mockCompleteTx).toHaveBeenCalledWith(
      "t1", "s1", [], [],
      { inTransitIds: [], reservedIds: ["rsv"], excludedIds: ["sld", "ofs", "fpo", "po"] },
      "counting_complete", [],
    );
  });

  it("still reports a unit that left the branch as missing", async () => {
    mockFindSession.mockResolvedValue(session(["gone"]));
    await stockAuditService.completeCounting("t1", "u1", "s1");
    expect(mockCompleteTx).toHaveBeenCalledWith(
      "t1", "s1", ["gone"], [], none, "variances_under_investigation", [],
    );
  });
});

describe("stockAuditService.completeCounting after a recount", () => {
  beforeEach(() => jest.clearAllMocks());

  const recountedSession = (status: string) => ({
    ...session([]),
    recountedSerialNos: ["SN-1"],
    lines: [
      {
        id: "l1",
        status,
        expectedInCount: true,
        countedStatusCode: "DU",
        serialNumber: { serialNo: "SN-1" },
      },
    ],
  });

  it.each(["pending", "counted"])(
    "matches a %s unit whose system status was changed to the counted one",
    async (status) => {
      mockFindSession.mockResolvedValue(recountedSession(status));
      mockLive.mockResolvedValueOnce(new Map([["l1", { id: "id-du", code: "DU" }]]));
      await stockAuditService.completeCounting("t1", "u1", "s1");
      expect(mockCompleteTx).toHaveBeenCalledWith("t1", "s1", [], [], none, "counting_complete", [
        {
          lineId: "l1",
          systemStatusCodeId: "id-du",
          countedById: status === "pending" ? "u1" : undefined,
          remark: "IN FILE AND IN DU",
          variance: null,
        },
      ]);
    },
  );

  it("opens a status mismatch again, not missing, when the system status still differs", async () => {
    mockFindSession.mockResolvedValue(recountedSession("pending"));
    mockLive.mockResolvedValueOnce(new Map([["l1", { id: "id-stk", code: "STK" }]]));
    await stockAuditService.completeCounting("t1", "u1", "s1");
    expect(mockCompleteTx).toHaveBeenCalledWith(
      "t1", "s1", [], [], none, "variances_under_investigation",
      [
        expect.objectContaining({
          remark: "IN FILE NOT IN DU",
          variance: { type: "status_mismatch", description: "System STK; P-COUNT DU" },
        }),
      ],
    );
  });
});
