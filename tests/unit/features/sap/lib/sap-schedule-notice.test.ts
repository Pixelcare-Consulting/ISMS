// The permission constants reach next-auth and Prisma through lib/auth; none of it runs here.
jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));
jest.mock("@/lib/database/client", () => ({ prisma: {} }));

import {
  branchDeliveryOutcome,
  errorOutcome,
  parseNoticeState,
  planSapScheduleNotices,
  pulloutOutcome,
  scDeliveryOutcome,
  scheduledRunStatus,
  scheduledRunSummary,
} from "@/features/sap/lib/sap-schedule-notice";

const copyTo = {
  applied: 0,
  failed: 0,
  flagged: 0,
  importedOrders: 0,
  soImportOff: true,
  skippedOrders: 0,
  skippedOrderReasons: [],
  soImportError: null,
};
const pullouts = {
  total: 3,
  checked: 3,
  pulledOutPullouts: 0,
  pulledOutUnits: 0,
  redeliveries: 0,
  waitingUnits: 0,
  failures: [],
  notes: [],
};

describe("channel outcomes", () => {
  it("counts applied documents and imported orders as found on branch deliveries", () => {
    expect(branchDeliveryOutcome({ ...copyTo, applied: 2 }).found).toBe(true);
    expect(branchDeliveryOutcome({ ...copyTo, importedOrders: 1, soImportOff: false }).found).toBe(true);
    const quiet = branchDeliveryOutcome(copyTo);
    expect(quiet).toMatchObject({ found: false, problems: [], warning: false });
  });

  it("leaves documents that could not be added to the Copy To attention notice", () => {
    const outcome = branchDeliveryOutcome({ ...copyTo, failed: 1 });
    expect(outcome.problems).toEqual([]);
    expect(outcome.warning).toBe(true);
  });

  it("reports SC DR problems", () => {
    const outcome = scDeliveryOutcome({ ordersChecked: 2, deliveriesCreated: 0, serialCount: 0, problems: ["DR 7: no serials"] });
    expect(outcome).toMatchObject({ found: false, problems: ["DR 7: no serials"], warning: true });
  });

  it("treats pulled-out units and redeliveries as found, failures and notes as problems", () => {
    const outcome = pulloutOutcome("branchPullouts", {
      ...pullouts,
      pulledOutUnits: 4,
      failures: ["PO-1: SAP timeout"],
      notes: ["PO-2: Return 9 is cancelled"],
    });
    expect(outcome.found).toBe(true);
    expect(outcome.problems).toEqual(["PO-1: SAP timeout", "PO-2: Return 9 is cancelled"]);
    expect(outcome.description).not.toMatch(/Run Check SAP again/);
  });
});

describe("scheduledRunStatus / summary", () => {
  it("is Failed only when every part threw", () => {
    const failed = errorOutcome("branchPullouts", new Error("down"));
    const ok = pulloutOutcome("scPullouts", pullouts);
    expect(scheduledRunStatus([failed], false)).toBe("FAILED");
    expect(scheduledRunStatus([failed, ok], false)).toBe("PARTIAL");
    expect(scheduledRunStatus([ok], true)).toBe("PARTIAL");
    expect(scheduledRunStatus([ok], false)).toBe("SUCCESS");
  });

  it("names each part and says when the run carries on", () => {
    const summary = scheduledRunSummary([pulloutOutcome("branchPullouts", pullouts)], true);
    expect(summary).toMatch(/^Branch pull-outs: Checked 3 pull-outs in SAP: nothing new\./);
    expect(summary).toMatch(/next run/);
  });
});

describe("planSapScheduleNotices", () => {
  const problem = pulloutOutcome("branchPullouts", { ...pullouts, failures: ["PO-1: SAP timeout"] });

  it("notifies the channel's audience when something came in", () => {
    const { notices } = planSapScheduleNotices([branchDeliveryOutcome({ ...copyTo, applied: 1 })], {});
    expect(notices).toEqual([
      expect.objectContaining({
        permission: "logistics.delivery.dispatch",
        type: "sap-schedule:branchDeliveries",
        href: "/logistics/deliveries",
        title: "Branch deliveries: Added 1 SAP document to deliveries",
      }),
    ]);
    expect(notices[0]!.body).toMatch(/scheduled SAP check/);
  });

  it("marks a notice that reports a failure as an error", () => {
    const { notices } = planSapScheduleNotices([errorOutcome("scDeliveries", new Error("down"))], {});
    expect(notices[0]!.type).toBe("sap-schedule:scDeliveries:error");
  });

  it("says nothing when nothing came in and there are no problems", () => {
    expect(planSapScheduleNotices([pulloutOutcome("scPullouts", pullouts)], {}).notices).toEqual([]);
  });

  it("tells a problem once, again only when it changes, and again after it cleared", () => {
    const first = planSapScheduleNotices([problem], {});
    expect(first.notices).toHaveLength(1);

    const repeat = planSapScheduleNotices([problem], first.state);
    expect(repeat.notices).toHaveLength(0);

    const changed = pulloutOutcome("branchPullouts", { ...pullouts, failures: ["PO-3: SAP timeout"] });
    expect(planSapScheduleNotices([changed], repeat.state).notices).toHaveLength(1);

    const cleared = planSapScheduleNotices([pulloutOutcome("branchPullouts", pullouts)], repeat.state);
    expect(cleared.state.branchPullouts).toBeNull();
    expect(planSapScheduleNotices([problem], cleared.state).notices).toHaveLength(1);
  });

  it("keeps the state of channels that did not run this tick", () => {
    const { state } = planSapScheduleNotices([problem], { scPullouts: "abc" });
    expect(state.scPullouts).toBe("abc");
  });

  it("reads only known channels from stored state", () => {
    expect(parseNoticeState({ branchPullouts: "x", other: "y", scPullouts: 3 })).toEqual({ branchPullouts: "x" });
    expect(parseNoticeState(null)).toEqual({});
  });
});
