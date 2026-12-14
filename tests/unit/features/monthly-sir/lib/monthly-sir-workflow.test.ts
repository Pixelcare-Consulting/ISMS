import type { MonthlySirNextStepCapabilities } from "@/features/monthly-sir/lib/monthly-sir-workflow";
import {
  buildOpenPcountBlockerSummary,
  expectedLineTotalsBySession,
  manilaMonthBounds,
  manilaMonthKey,
  MONTHLY_SIR_STAGE_FILTERS,
  MONTHLY_SIR_STAGE_FILTER_LABELS,
  MONTHLY_SIR_WORKFLOW_STAGE_LABELS,
  MONTHLY_SIR_WORKFLOW_STAGES,
  monthlySirLineProgress,
  monthlySirMatchesStage,
  monthlySirNextStep,
  monthlySirWorkflowStage,
  parseMonthlySirMonth,
  parseMonthlySirStage,
  resolveMonthlySirValidationPeriods,
} from "@/features/monthly-sir/lib/monthly-sir-workflow";

const noneCapabilities: MonthlySirNextStepCapabilities = {
  canApprove: false,
  canUpload: false,
  canScanSerials: false,
  canOpenPcount: false,
  canGenerateVariance: false,
};

describe("manila month key and bounds", () => {
  it("uses the Asia/Manila calendar, including the UTC+8 date line", () => {
    expect(manilaMonthKey(new Date("2026-02-28T15:59:59.999Z"))).toBe("2026-02");
    expect(manilaMonthKey(new Date("2026-02-28T16:00:00.000Z"))).toBe("2026-03");
    expect(manilaMonthKey(new Date("2026-12-31T15:59:59.999Z"))).toBe("2026-12");
    expect(manilaMonthKey(new Date("2026-12-31T16:00:00.000Z"))).toBe("2027-01");
  });

  it("returns a half-open createdAt window and rejects keys that are not a month", () => {
    const march = manilaMonthBounds("2026-03");
    expect(march).toEqual({
      monthKey: "2026-03",
      start: new Date("2026-02-28T16:00:00.000Z"),
      endExclusive: new Date("2026-03-31T16:00:00.000Z"),
    });

    const december = manilaMonthBounds("2026-12");
    expect(december?.start).toEqual(new Date("2026-11-30T16:00:00.000Z"));
    expect(december?.endExclusive).toEqual(new Date("2026-12-31T16:00:00.000Z"));

    expect(manilaMonthBounds("2026-13")).toBeNull();
    expect(manilaMonthBounds("2026-00")).toBeNull();
    expect(manilaMonthBounds("2026-3")).toBeNull();
    expect(parseMonthlySirMonth(" 2026-03 ")).toBe("2026-03");
    expect(parseMonthlySirMonth("nope")).toBeUndefined();
    expect(parseMonthlySirMonth("")).toBeUndefined();
  });
});

describe("monthlySirWorkflowStage", () => {
  const uploadedAt = new Date("2026-03-02T00:00:00.000Z");

  it("lets request status win over the session", () => {
    expect(
      monthlySirWorkflowStage({
        status: "rejected",
        sessionStatus: "closed",
        uploadedAt,
      }),
    ).toBe("disapproved");
    expect(
      monthlySirWorkflowStage({
        status: "pending",
        sessionStatus: "in_progress",
        uploadedAt,
      }),
    ).toBe("for_approval");
  });

  it("derives the session and upload stages for an approved request", () => {
    expect(
      monthlySirWorkflowStage({
        status: "approved",
        sessionStatus: "closed",
        uploadedAt,
      }),
    ).toBe("completed");
    expect(
      monthlySirWorkflowStage({
        status: "approved",
        sessionStatus: "adjustment_requested",
        uploadedAt,
      }),
    ).toBe("completed");
    expect(MONTHLY_SIR_WORKFLOW_STAGES).not.toContain("pending_sap");
    expect(Object.values(MONTHLY_SIR_WORKFLOW_STAGE_LABELS)).not.toContain(
      "Pending SAP",
    );
    expect(
      monthlySirWorkflowStage({
        status: "approved",
        sessionStatus: "in_progress",
        uploadedAt,
      }),
    ).toBe("uploaded");
    expect(
      monthlySirWorkflowStage({
        status: "approved",
        sessionStatus: null,
        uploadedAt,
      }),
    ).toBe("uploaded");
    expect(
      monthlySirWorkflowStage({
        status: "approved",
        sessionStatus: null,
        uploadedAt: null,
      }),
    ).toBe("approved");
    expect(
      monthlySirWorkflowStage({
        status: "approved",
        sessionStatus: "counting_complete",
        uploadedAt: null,
      }),
    ).toBe("approved");
  });
});

describe("monthlySirMatchesStage", () => {
  const uploadedAt = new Date("2026-03-02T00:00:00.000Z");

  it("keeps pagination filters aligned with the chip predicates", () => {
    const uploadedWithoutSession = {
      status: "approved" as const,
      sessionStatus: null,
      uploadedAt,
    };
    expect(monthlySirMatchesStage(uploadedWithoutSession, "uploaded")).toBe(true);
    expect(monthlySirMatchesStage(uploadedWithoutSession, "approved")).toBe(false);

    const approvedOpen = {
      status: "approved" as const,
      sessionStatus: "in_progress" as const,
      uploadedAt: null,
    };
    expect(monthlySirMatchesStage(approvedOpen, "approved")).toBe(true);
    expect(monthlySirMatchesStage(approvedOpen, "uploaded")).toBe(false);

    const postedLocally = {
      status: "approved" as const,
      sessionStatus: "adjustment_requested" as const,
      uploadedAt,
    };
    expect(monthlySirMatchesStage(postedLocally, "all")).toBe(true);
    expect(monthlySirMatchesStage(postedLocally, "completed")).toBe(true);
    expect(monthlySirMatchesStage(postedLocally, "in_progress")).toBe(false);
    expect(monthlySirMatchesStage(postedLocally, "uploaded")).toBe(false);
    expect(monthlySirMatchesStage(postedLocally, "approved")).toBe(false);
    expect(MONTHLY_SIR_STAGE_FILTERS).not.toContain("pending_sap");
    expect(Object.values(MONTHLY_SIR_STAGE_FILTER_LABELS)).not.toContain(
      "Pending SAP",
    );

    const closed = {
      status: "approved" as const,
      sessionStatus: "closed" as const,
      uploadedAt,
    };
    expect(monthlySirMatchesStage(closed, "completed")).toBe(true);
    expect(monthlySirMatchesStage(closed, "uploaded")).toBe(false);

    expect(
      monthlySirMatchesStage(
        { status: "pending", sessionStatus: null, uploadedAt: null },
        "for_approval",
      ),
    ).toBe(true);
    expect(
      monthlySirMatchesStage(
        { status: "rejected", sessionStatus: null, uploadedAt: null },
        "disapproved",
      ),
    ).toBe(true);
    expect(parseMonthlySirStage("uploaded")).toBe("uploaded");
    expect(parseMonthlySirStage("pending_sap")).toBe("all");
    expect(parseMonthlySirStage("in_progress")).toBe("in_progress");
    expect(parseMonthlySirStage("unknown")).toBe("all");
    expect(parseMonthlySirStage(null)).toBe("all");
  });
});

describe("monthlySirLineProgress", () => {
  it("counts expected lines only and does not divide by zero", () => {
    const totals = expectedLineTotalsBySession([
      { sessionId: "s1", status: "counted", expectedInCount: true, count: 2 },
      { sessionId: "s1", status: "pending", expectedInCount: true, count: 3 },
      { sessionId: "s1", status: "variance", expectedInCount: true, count: 1 },
      { sessionId: "s1", status: "resolved", expectedInCount: true, count: 1 },
      { sessionId: "s1", status: "counted", expectedInCount: false, count: 9 },
      { sessionId: "s2", status: "pending", expectedInCount: true, count: 4 },
    ]);

    expect(totals.get("s1")).toEqual({ expectedTotal: 7, expectedCounted: 4 });
    expect(totals.get("s2")).toEqual({ expectedTotal: 4, expectedCounted: 0 });

    expect(
      monthlySirLineProgress({
        hasSession: true,
        expectedTotal: 7,
        expectedCounted: 4,
      }),
    ).toEqual({ counted: 4, expected: 7, ratio: 4 / 7 });
    expect(
      monthlySirLineProgress({
        hasSession: true,
        expectedTotal: 4,
        expectedCounted: 0,
      }),
    ).toEqual({ counted: 0, expected: 4, ratio: 0 });
    expect(
      monthlySirLineProgress({
        hasSession: false,
        expectedTotal: 4,
        expectedCounted: 1,
      }),
    ).toBeNull();
    expect(
      monthlySirLineProgress({
        hasSession: true,
        expectedTotal: 0,
        expectedCounted: 0,
      }),
    ).toBeNull();
  });
});

describe("monthlySirNextStep", () => {
  it("picks one step from status, session, upload, and capabilities", () => {
    expect(
      monthlySirNextStep({
        status: "pending",
        sessionStatus: null,
        uploadedAt: null,
        capabilities: { ...noneCapabilities, canApprove: true },
      }).kind,
    ).toBe("approve");
    expect(
      monthlySirNextStep({
        status: "rejected",
        sessionStatus: null,
        uploadedAt: null,
        capabilities: noneCapabilities,
      }),
    ).toEqual({ kind: "none", message: "No further action" });
    expect(
      monthlySirNextStep({
        status: "approved",
        sessionStatus: "in_progress",
        uploadedAt: null,
        capabilities: { ...noneCapabilities, canUpload: true, canScanSerials: true },
      }).kind,
    ).toBe("upload_file");
    expect(
      monthlySirNextStep({
        status: "approved",
        sessionStatus: "in_progress",
        uploadedAt: new Date("2026-03-02T00:00:00.000Z"),
        capabilities: { ...noneCapabilities, canOpenPcount: true, canGenerateVariance: true },
      }).kind,
    ).toBe("open_session");
    expect(
      monthlySirNextStep({
        status: "approved",
        sessionStatus: "adjustment_requested",
        uploadedAt: new Date("2026-03-02T00:00:00.000Z"),
        capabilities: { ...noneCapabilities, canOpenPcount: true },
      }),
    ).toEqual({ kind: "none", message: "No further action" });
    expect(
      monthlySirNextStep({
        status: "approved",
        sessionStatus: "adjustment_requested",
        uploadedAt: new Date("2026-03-02T00:00:00.000Z"),
        capabilities: { ...noneCapabilities, canGenerateVariance: true },
      }).kind,
    ).toBe("generate_variance");
    expect(
      monthlySirNextStep({
        status: "approved",
        sessionStatus: "closed",
        uploadedAt: new Date("2026-03-02T00:00:00.000Z"),
        capabilities: noneCapabilities,
      }).kind,
    ).toBe("none");
  });
});

describe("open P-Count validation helpers", () => {
  it("resolves validation periods from selected month and current Manila month", () => {
    const now = new Date("2026-12-14T02:00:00.000Z");
    expect(resolveMonthlySirValidationPeriods("", now).map((p) => p.monthKey)).toEqual(["2026-12"]);
    expect(resolveMonthlySirValidationPeriods("2026-12", now).map((p) => p.monthKey)).toEqual([
      "2026-12",
    ]);
    expect(resolveMonthlySirValidationPeriods("2026-11", now).map((p) => p.monthKey)).toEqual([
      "2026-11",
      "2026-12",
    ]);
  });

  it("summarizes open P-Counts and formats session previews", () => {
    expect(
      buildOpenPcountBlockerSummary({
        periodKey: "2026-12",
        pendingRequests: 0,
        incompleteSessions: [],
      }),
    ).toEqual({
      blocked: false,
      periodKey: "2026-12",
      periodLabel: "Dec 2026",
      pendingRequests: 0,
      incompleteCount: 0,
      sessionNos: [],
      message: null,
    });

    const blocker = buildOpenPcountBlockerSummary({
      periodKey: "2026-12",
      pendingRequests: 1,
      incompleteSessions: [
        { sessionNo: "CNT-1", status: "in_progress" },
        { sessionNo: "CNT-2", status: "counting_complete" },
        { sessionNo: "CNT-3", status: "in_progress" },
        { sessionNo: "CNT-4", status: "in_progress" },
        { sessionNo: "CNT-5", status: "in_progress" },
        { sessionNo: "CNT-6", status: "in_progress" },
      ],
    });
    expect(blocker.blocked).toBe(true);
    expect(blocker.incompleteCount).toBe(6);
    expect(blocker.message).toContain("Dec 2026");
    expect(blocker.message).toContain("CNT-1, CNT-2, CNT-3, CNT-4, CNT-5, +1 more");
    expect(blocker.message).toContain("unfreeze serial numbers");
  });
});
