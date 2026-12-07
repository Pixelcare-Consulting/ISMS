jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));
jest.mock("@/lib/database/client", () => ({ prisma: {} }));
jest.mock("@/lib/shared/logger", () => ({ logger: { error: jest.fn(), warn: jest.fn() } }));
jest.mock("@/features/sap/repositories/sap-scheduled-check.repository", () => ({
  sapScheduledCheckRepository: { ensure: jest.fn(), claim: jest.fn(), finish: jest.fn() },
}));
jest.mock("@/features/logistics/services/sap-copy-to-follow.service", () => ({ runSapCopyToFollow: jest.fn() }));
jest.mock("@/features/service-center-ordering/services/sc-order-sap-check.service", () => ({
  checkScOrdersInSap: jest.fn(),
}));
jest.mock("@/features/logistics/services/pullout-sap-check.service", () => ({ checkInTransitPulloutsPage: jest.fn() }));
jest.mock("@/features/service-center-ops/services/sc-pullout-sap-check.service", () => ({
  checkInTransitScPulloutsPage: jest.fn(),
}));
jest.mock("@/features/notifications/services/notification.service", () => ({
  notificationService: { createNotification: jest.fn() },
}));

import { checkInTransitPulloutsPage } from "@/features/logistics/services/pullout-sap-check.service";
import { runSapCopyToFollow } from "@/features/logistics/services/sap-copy-to-follow.service";
import { notificationService } from "@/features/notifications/services/notification.service";
import { SAP_SCHEDULE_DEFAULTS } from "@/features/sap/lib/sap-schedule";
import { sapScheduledCheckRepository as repo } from "@/features/sap/repositories/sap-scheduled-check.repository";
import { runDueSapScheduledChecks } from "@/features/sap/services/sap-scheduled-check.service";
import { checkInTransitScPulloutsPage } from "@/features/service-center-ops/services/sc-pullout-sap-check.service";
import { checkScOrdersInSap } from "@/features/service-center-ordering/services/sc-order-sap-check.service";

type Mock = jest.Mock;

const NOW = new Date("2026-12-07T10:01:00+08:00");

function row(job: "DELIVERY" | "PULLOUT", overrides: Record<string, unknown> = {}) {
  return {
    job,
    ...SAP_SCHEDULE_DEFAULTS[job],
    lastStartedAt: null,
    lastFinishedAt: null,
    lastStatus: null,
    lastSummary: null,
    continuation: null,
    noticeState: null,
    ...overrides,
  };
}

const copyTo = {
  applied: 0,
  failed: 0,
  flagged: 0,
  scanned: 0,
  importedOrders: 0,
  soImportOff: true,
  skippedOrders: 0,
  skippedOrderReasons: [],
  soImportError: null,
};
const scOrders = { ordersChecked: 0, deliveriesCreated: 0, serialCount: 0, problems: [] };
const emptyPage = {
  result: {
    total: 0,
    checked: 0,
    pulledOutPullouts: 0,
    pulledOutUnits: 0,
    redeliveries: 0,
    waitingUnits: 0,
    failures: [],
    notes: [],
  },
  finished: true,
  resumeAfter: null,
};

function rows(delivery: object, pullout: object) {
  (repo.ensure as Mock).mockImplementation(async (_t: string, job: string) => (job === "DELIVERY" ? delivery : pullout));
}

function finishCall(job: string) {
  return (repo.finish as Mock).mock.calls.find((call) => call[1] === job)?.[2];
}

beforeEach(() => {
  jest.clearAllMocks();
  (repo.claim as Mock).mockResolvedValue(true);
  (runSapCopyToFollow as Mock).mockResolvedValue(copyTo);
  (checkScOrdersInSap as Mock).mockResolvedValue(scOrders);
  (checkInTransitPulloutsPage as Mock).mockResolvedValue(emptyPage);
  (checkInTransitScPulloutsPage as Mock).mockResolvedValue(emptyPage);
});

describe("runDueSapScheduledChecks", () => {
  it("runs both jobs when due, as the scheduled actor for every place", async () => {
    rows(row("DELIVERY"), row("PULLOUT"));
    const outcomes = await runDueSapScheduledChecks("t1", NOW);

    expect(outcomes.map((o) => [o.job, o.ran, o.status])).toEqual([
      ["DELIVERY", true, "SUCCESS"],
      ["PULLOUT", true, "SUCCESS"],
    ]);
    expect(repo.claim).toHaveBeenCalledWith("t1", "DELIVERY", null, NOW);
    expect(checkScOrdersInSap).toHaveBeenCalledWith("t1", null, null);
    expect(checkInTransitPulloutsPage).toHaveBeenCalledWith(
      { tenantId: "t1", userId: null, scheduled: true },
      expect.objectContaining({ after: null }),
    );
    expect(finishCall("PULLOUT")).toMatchObject({ status: "SUCCESS", continuation: null });
    expect(notificationService.createNotification).not.toHaveBeenCalled();
  });

  it("skips jobs that are off, not due, or taken by another tick", async () => {
    rows(row("DELIVERY", { enabled: false }), row("PULLOUT", { lastStartedAt: new Date("2026-12-07T10:00:30+08:00") }));
    const outcomes = await runDueSapScheduledChecks("t1", NOW);
    expect(outcomes.map((o) => o.skipped)).toEqual(["off", "not_due"]);

    (repo.claim as Mock).mockResolvedValue(false);
    rows(row("DELIVERY"), row("PULLOUT", { enabled: false }));
    expect((await runDueSapScheduledChecks("t1", NOW))[0]).toMatchObject({ ran: false, skipped: "taken" });
    expect(runSapCopyToFollow).not.toHaveBeenCalled();
  });

  it("carries a pull-out run that ran out of time on to the next tick, branches before SCs", async () => {
    rows(row("DELIVERY", { enabled: false }), row("PULLOUT"));
    const cursor = { createdAt: "2026-12-01T00:00:00.000Z", id: "po-9" };
    (checkInTransitPulloutsPage as Mock).mockResolvedValueOnce({
      ...emptyPage,
      result: { ...emptyPage.result, total: 50, checked: 20 },
      finished: false,
      resumeAfter: cursor,
    });

    const [, first] = await runDueSapScheduledChecks("t1", NOW);
    expect(first).toMatchObject({ ran: true, status: "PARTIAL" });
    expect(checkInTransitScPulloutsPage).not.toHaveBeenCalled();
    const continuation = finishCall("PULLOUT").continuation;
    expect(continuation).toEqual({ branch: { done: false, after: cursor }, sc: { done: false, after: null } });

    // Next tick, two minutes later: due because it is carrying on, though 10:00 already ran.
    jest.clearAllMocks();
    (repo.claim as Mock).mockResolvedValue(true);
    (checkInTransitPulloutsPage as Mock).mockResolvedValue(emptyPage);
    (checkInTransitScPulloutsPage as Mock).mockResolvedValue(emptyPage);
    rows(
      row("DELIVERY", { enabled: false }),
      row("PULLOUT", { lastStartedAt: NOW, lastFinishedAt: new Date(NOW.getTime() + 60_000), continuation }),
    );
    const [, second] = await runDueSapScheduledChecks("t1", new Date(NOW.getTime() + 120_000));
    expect(second).toMatchObject({ ran: true, status: "SUCCESS" });
    expect(checkInTransitPulloutsPage).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ after: cursor }));
    expect(checkInTransitScPulloutsPage).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ after: null }));
    expect(finishCall("PULLOUT").continuation).toBeNull();
  });

  it("notifies what came in, keeps one part's SAP error from stopping the other", async () => {
    rows(row("DELIVERY"), row("PULLOUT", { enabled: false }));
    (runSapCopyToFollow as Mock).mockRejectedValue(new Error("SAP unreachable"));
    (checkScOrdersInSap as Mock).mockResolvedValue({ ...scOrders, ordersChecked: 1, deliveriesCreated: 1, serialCount: 2 });

    const [delivery] = await runDueSapScheduledChecks("t1", NOW);
    expect(delivery).toMatchObject({ ran: true, status: "PARTIAL" });
    const titles = (notificationService.createNotification as Mock).mock.calls.map((call) => call[0].data.title);
    expect(titles).toEqual([
      "Branch deliveries: Could not check SAP",
      "Service center deliveries: Added 1 delivery from SAP (2 units)",
    ]);
    expect((notificationService.createNotification as Mock).mock.calls[1][0].data).toMatchObject({
      audience: "PERMISSION",
      permissionKey: "service_centers.logistics.manage",
    });
  });

  it("records a run ISMS itself could not finish as Failed and still runs the other job", async () => {
    rows(row("DELIVERY"), row("PULLOUT"));
    (repo.finish as Mock).mockImplementationOnce(async () => {
      throw new Error("db down");
    });
    const outcomes = await runDueSapScheduledChecks("t1", NOW);
    expect(outcomes[0]).toMatchObject({ job: "DELIVERY", status: "FAILED" });
    expect(outcomes[1]).toMatchObject({ job: "PULLOUT", ran: true });
  });
});
