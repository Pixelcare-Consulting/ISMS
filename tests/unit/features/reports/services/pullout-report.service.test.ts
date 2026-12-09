jest.mock("@/lib/database/client", () => ({
  prisma: { auditLog: { findMany: jest.fn() }, branchPullout: { findMany: jest.fn() } },
}));

import { pulloutReportGroup } from "@/features/reports/constants/pullout-report";
import {
  pulloutReportService,
  pulloutStatusDate,
} from "@/features/reports/services/pullout-report.service";
import { prisma } from "@/lib/database/client";

const auditFindMany = prisma.auditLog.findMany as jest.Mock;
const pulloutFindMany = prisma.branchPullout.findMany as jest.Mock;

// 2026-12-02 in Manila.
const day = { from: new Date("2026-12-01T16:00:00.000Z"), to: new Date("2026-12-02T15:59:59.999Z") };
const SENT = new Date("2026-12-02T03:15:00.000Z");

function line(serialNo: string, over: Record<string, unknown> = {}) {
  return {
    remarks: " Fragile ",
    sapDocType: null,
    sapDocNum: null,
    priorStatusCode: { code: "STK" },
    reasonCode: { name: "Overstock" },
    problemDescriptions: [],
    classifications: [{ pulloutClassification: { name: "B" } }],
    packingConditions: [{ unitPackingCondition: { name: "Original box" } }],
    accessoryCompletenesses: [
      { accessoryCompleteness: { name: "Charger" } },
      { accessoryCompleteness: { name: "Manual" } },
    ],
    serialNumber: { serialNo, model: { skuCode: "SKU-1", name: "Model One" } },
    ...over,
  };
}

function pullout(over: Record<string, unknown> = {}) {
  return {
    id: "p1",
    pulloutNo: "PLT-1",
    createdAt: new Date("2026-11-30T01:00:00.000Z"),
    updatedAt: new Date("2026-12-02T05:00:00.000Z"),
    waybillNo: "WB-1",
    courierName: "LBC",
    scheduledAt: null,
    actualScheduledDate: new Date("2026-12-02T00:00:00.000Z"),
    statusCode: { code: "in_transit", name: "Pull-out in transit" },
    branch: { name: "Branch A" },
    createdBy: { name: " ", email: "ps@x.ph" },
    _count: { lines: 3 },
    lines: [line("SN-1"), line("SN-2", { sapDocType: "IT", sapDocNum: 88, priorStatusCode: { code: "DEF" } })],
    ...over,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  auditFindMany.mockResolvedValue([]);
  pulloutFindMany.mockResolvedValue([]);
});

describe("pulloutReportGroup", () => {
  it("puts legacy codes with the step that replaced them and leaves drafts out", () => {
    expect(pulloutReportGroup("pending_logistics")).toBe("FOR_PULLOUT");
    expect(pulloutReportGroup("completed")).toBe("PULLED_OUT");
    expect(pulloutReportGroup("draft")).toBeNull();
  });
});

describe("pulloutStatusDate", () => {
  const dates = { createdAt: new Date("2026-11-30T00:00:00.000Z"), updatedAt: new Date("2026-12-02T00:00:00.000Z") };

  it("dates a reserve pull-out by its request", () => {
    expect(pulloutStatusDate("PENDING_TL", dates, SENT)).toBe(dates.createdAt);
  });

  it("dates the later steps by their history entry, or the last update without one", () => {
    expect(pulloutStatusDate("IN_TRANSIT", dates, SENT)).toBe(SENT);
    expect(pulloutStatusDate("IN_TRANSIT", dates, undefined)).toBe(dates.updatedAt);
  });
});

describe("pulloutReportService.listRows", () => {
  it("lists each in-transit pull-out sent in the window with its units under it", async () => {
    auditFindMany
      .mockResolvedValueOnce([{ entityId: "p1" }])
      .mockResolvedValueOnce([{ entityId: "p1", action: "pullout.finalized", createdAt: SENT }]);
    pulloutFindMany.mockResolvedValue([pullout()]);

    const rows = await pulloutReportService.listRows("t1", { ...day, statusGroups: ["IN_TRANSIT"] });

    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      date: "2026-12-02",
      statusDate: "2026-12-02 11:15",
      pulloutNo: "PLT-1",
      branch: "Branch A",
      status: "Pull-out in transit",
      createdAt: "2026-11-30 09:00",
      createdBy: "ps@x.ph",
      waybillNo: "WB-1",
      courier: "LBC",
      scheduledAt: "",
      actualPulloutDate: "2026-12-02",
      unitCount: 3,
      pulloutLabel: "PLT-1 · Branch A · Pull-out in transit · 2026-12-02 11:15 · Waybill WB-1 · Courier LBC · 3 units",
      serialNo: "SN-1",
      skuCode: "SKU-1",
      model: "Model One",
      condition: "STK",
      reason: "Overstock",
      problemDescription: "",
      classification: "B",
      packingCondition: "Original box",
      accessoryCompleteness: "Charger, Manual",
      remarks: "Fragile",
      sapDocument: "",
      sapDocDate: "",
    });
    expect(rows[1]).toMatchObject({ serialNo: "SN-2", condition: "DEF", sapDocument: "IT: 88" });
  });

  it("drops a pull-out updated in the window but sent before it", async () => {
    auditFindMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { entityId: "p1", action: "pullout.finalized", createdAt: new Date("2026-11-30T02:00:00.000Z") },
      ]);
    pulloutFindMany.mockResolvedValue([pullout()]);

    await expect(pulloutReportService.listRows("t1", { ...day, statusGroups: ["IN_TRANSIT"] })).resolves.toEqual([]);
  });

  it("asks only for matching units and pull-outs that have one", async () => {
    await pulloutReportService.listRows("t1", {
      ...day,
      statusGroups: ["IN_TRANSIT"],
      branchIds: ["b1"],
      conditions: ["DEF"],
      reasonCodeIds: ["r1"],
      sapStatus: "NOT_IN_SAP",
    });

    const units = { priorStatusCode: { code: { in: ["DEF"] } }, reasonCodeId: { in: ["r1"] }, sapDocType: null };
    const query = pulloutFindMany.mock.calls[0][0];
    expect(query.where).toMatchObject({ tenantId: "t1", branchId: { in: ["b1"] }, lines: { some: units } });
    expect(query.select.lines.where).toEqual(units);
  });

  it("reads reserve pull-outs by request date without the history", async () => {
    await pulloutReportService.listRows("t1", { ...day, statusGroups: ["PENDING_TL"] });

    expect(auditFindMany).not.toHaveBeenCalled();
    expect(pulloutFindMany.mock.calls[0][0].where.OR).toEqual([
      { statusCode: { code: { in: ["requested", "pending_tl"] } }, createdAt: { gte: day.from, lte: day.to } },
    ]);
  });

  it("returns nothing without a status or a branch in scope", async () => {
    await expect(pulloutReportService.listRows("t1", { ...day, statusGroups: [] })).resolves.toEqual([]);
    await expect(
      pulloutReportService.listRows("t1", { ...day, statusGroups: ["IN_TRANSIT"], branchIds: [] }),
    ).resolves.toEqual([]);
    expect(pulloutFindMany).not.toHaveBeenCalled();
  });
});
