import {
  summarizePulloutSapCheckAll,
  type PulloutSapCheckAllResult,
} from "@/features/logistics/lib/pullout-sap-check-all";

function result(overrides: Partial<PulloutSapCheckAllResult> = {}): PulloutSapCheckAllResult {
  return {
    total: 2,
    checked: 2,
    pulledOutPullouts: 0,
    pulledOutUnits: 0,
    redeliveries: 0,
    waitingUnits: 0,
    failures: [],
    notes: [],
    ...overrides,
  };
}

describe("summarizePulloutSapCheckAll", () => {
  it("says there is nothing to check when no pull-out is in transit", () => {
    expect(summarizePulloutSapCheckAll(result({ total: 0, checked: 0 }))).toMatchObject({
      tone: "info",
      title: "No pull-outs in transit",
    });
  });

  it("reports nothing new when SAP has no documents yet", () => {
    const summary = summarizePulloutSapCheckAll(result({ waitingUnits: 4 }));
    expect(summary.tone).toBe("info");
    expect(summary.title).toBe("Checked 2 pull-outs in SAP: nothing new");
    expect(summary.description).toBe("4 units not in SAP yet.");
  });

  it("lists what moved", () => {
    const summary = summarizePulloutSapCheckAll(
      result({ pulledOutUnits: 3, pulledOutPullouts: 1, redeliveries: 1 }),
    );
    expect(summary.tone).toBe("success");
    expect(summary.description).toBe("3 units pulled out, 1 pull-out now Pulled out, 1 redelivery brought in.");
  });

  it("warns about failures and pull-outs left unchecked, capping the lines", () => {
    const summary = summarizePulloutSapCheckAll(
      result({
        total: 10,
        checked: 6,
        failures: ["PLT-1: a", "PLT-2: b"],
        notes: ["PLT-3: c", "PLT-4: d"],
      }),
    );
    expect(summary.tone).toBe("warning");
    expect(summary.description).toBe(
      "4 pull-outs not checked in time. Run Check SAP again. PLT-1: a PLT-2: b PLT-3: c and 1 more.",
    );
  });
});
