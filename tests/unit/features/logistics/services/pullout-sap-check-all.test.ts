jest.mock("@/lib/database/client", () => ({ prisma: {} }));
jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));
jest.mock("@/features/sap/services/sap-service-layer.service", () => ({
  sapServiceLayerService: { getCredentials: jest.fn() },
}));
jest.mock("@/features/reason-status/services/reason-status.service", () => ({
  reasonStatusService: { requireCodeId: jest.fn() },
}));
jest.mock("@/features/logistics/services/pullout-sap-document.service", () => ({
  findPulloutSapDocuments: jest.fn(),
  findSapRedeliveries: jest.fn(),
}));
jest.mock("@/lib/shared/logger", () => ({ logger: { warn: jest.fn() } }));

import type { PulloutSapCheckResult } from "@/features/logistics/lib/pullout-sap-document";
import { runPulloutSapCheckAll } from "@/features/logistics/services/pullout-sap-check.runner";
import { sapServiceLayerService } from "@/features/sap/services/sap-service-layer.service";

const getCredentials = jest.mocked(sapServiceLayerService.getCredentials);

function one(overrides: Partial<PulloutSapCheckResult> = {}): PulloutSapCheckResult {
  return {
    id: "p",
    linkedDocuments: [],
    linkedCount: 0,
    pulledOutCount: 0,
    redeliveries: [],
    waitingCount: 0,
    headerPulledOut: false,
    notes: [],
    ...overrides,
  };
}

const PULLOUTS = [
  { id: "p1", pulloutNo: "PLT-1" },
  { id: "p2", pulloutNo: "PLT-2" },
  { id: "p3", pulloutNo: "PLT-3" },
];

describe("runPulloutSapCheckAll", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getCredentials.mockResolvedValue({} as never);
  });

  it("returns an empty result without reading SAP when nothing is in transit", async () => {
    const checkOne = jest.fn();
    const result = await runPulloutSapCheckAll("t1", [], checkOne);
    expect(result).toMatchObject({ total: 0, checked: 0 });
    expect(getCredentials).not.toHaveBeenCalled();
    expect(checkOne).not.toHaveBeenCalled();
  });

  it("stops before checking anything when SAP is not connected", async () => {
    getCredentials.mockResolvedValue(null);
    const checkOne = jest.fn();
    await expect(runPulloutSapCheckAll("t1", PULLOUTS, checkOne)).rejects.toThrow(/not connected/);
    expect(checkOne).not.toHaveBeenCalled();
  });

  it("adds up every pull-out and keeps going past one that fails", async () => {
    const checkOne = jest
      .fn()
      .mockResolvedValueOnce(one({ pulledOutCount: 2, headerPulledOut: true }))
      .mockRejectedValueOnce(new Error("Pull-out not found"))
      .mockResolvedValueOnce(
        one({
          pulledOutCount: 1,
          waitingCount: 3,
          notes: ["IT: 5 is cancelled in SAP, so it was not used"],
          redeliveries: [{ deliveryNo: "DLV-1", drNo: "9", unitCount: 1 }],
        }),
      );

    const result = await runPulloutSapCheckAll("t1", PULLOUTS, checkOne);

    expect(checkOne.mock.calls.map(([id]) => id)).toEqual(["p1", "p2", "p3"]);
    expect(result).toEqual({
      total: 3,
      checked: 3,
      pulledOutPullouts: 1,
      pulledOutUnits: 3,
      redeliveries: 1,
      waitingUnits: 3,
      failures: ["PLT-2: Pull-out not found"],
      notes: ["PLT-3: IT: 5 is cancelled in SAP, so it was not used"],
    });
  });

  it("stops starting pull-outs once the time budget is spent", async () => {
    const checkOne = jest.fn(async () => one());
    const result = await runPulloutSapCheckAll("t1", PULLOUTS, checkOne, { budgetMs: 0 });
    expect(checkOne).not.toHaveBeenCalled();
    expect(result).toMatchObject({ total: 3, checked: 0 });
  });
});
