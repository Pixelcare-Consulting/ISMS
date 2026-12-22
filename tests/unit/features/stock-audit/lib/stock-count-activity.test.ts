import { buildStockCountActivity } from "@/features/stock-audit/lib/stock-count-activity";
import type { StockCountSessionDetailDto } from "@/features/stock-audit/services/stock-count-session-detail";

function session(
  overrides: Partial<StockCountSessionDetailDto> = {},
): StockCountSessionDetailDto {
  return {
    id: "sess-1",
    sessionNo: "CNT-ABC",
    status: "in_progress",
    createdAt: "2026-12-01T01:00:00.000Z",
    closedAt: null,
    createdBy: { name: "Ana Cruz", email: "ana@example.com" },
    branch: { id: "br-1", name: "Makati", sapCode: "ABM001" },
    lines: [],
    variances: [],
    monthlySirRequest: null,
    ...overrides,
  };
}

describe("buildStockCountActivity", () => {
  it("lists real timestamps newest first and skips lines that were not counted", () => {
    const events = buildStockCountActivity(
      session({
        lines: [
          {
            id: "line-pending",
            status: "pending",
            expectedInCount: true,
            countedAt: null,
            countedStatusCode: null,
            notes: null,
            recounted: false,
            recountHistory: "",
            serialNumber: { serialNo: "SN-WAIT" },
            model: { skuCode: "SKU", name: "TV", brand: null },
            countedBy: null,
          },
          {
            id: "line-1",
            status: "counted",
            expectedInCount: true,
            countedAt: "2026-12-02T08:00:00.000Z",
            countedStatusCode: "STK",
            notes: null,
            recounted: false,
            recountHistory: "",
            serialNumber: { serialNo: "SN-1" },
            model: { skuCode: "SKU", name: "TV", brand: null },
            countedBy: { name: "Ben Reyes", email: "ben@example.com" },
          },
        ],
        variances: [
          {
            id: "var-1",
            varianceType: "missing",
            status: "open",
            description: null,
            createdAt: "2026-12-02T09:00:00.000Z",
            investigatedAt: null,
            investigationNotes: null,
            adjustmentRequestedAt: null,
            sapDocRef: null,
            investigatedBy: null,
            line: {
              id: "line-1",
              status: "variance",
              expectedInCount: true,
              countedStatusCode: null,
              serialNumber: { serialNo: "SN-1" },
              model: { skuCode: "SKU", name: "TV" },
            },
          },
        ],
      }),
    );

    expect(events.map((event) => event.kind)).toEqual([
      "variance_recorded",
      "serial_counted",
      "session_started",
    ]);
    expect(events[0]?.actorName).toBeNull();
    expect(events[1]).toMatchObject({
      message: "Serial SN-1 counted (STK)",
      actorName: "Ben Reyes",
    });
    expect(events[2]?.actorName).toBe("Ana Cruz");
    expect(events.some((event) => event.message.includes("SN-WAIT"))).toBe(
      false,
    );
  });

  it("states a SAP document only when one is stored", () => {
    const events = buildStockCountActivity(
      session({
        variances: [
          {
            id: "var-doc",
            varianceType: "missing",
            status: "closed",
            description: null,
            createdAt: "2026-12-03T01:00:00.000Z",
            investigatedAt: null,
            investigationNotes: null,
            adjustmentRequestedAt: "2026-12-03T02:00:00.000Z",
            sapDocRef: "4900123",
            investigatedBy: null,
            line: null,
          },
          {
            id: "var-pending",
            varianceType: "surplus",
            status: "sap_handoff",
            description: null,
            createdAt: "2026-12-03T01:00:00.000Z",
            investigatedAt: "2026-12-03T01:30:00.000Z",
            investigationNotes: "Checked",
            adjustmentRequestedAt: "2026-12-03T03:00:00.000Z",
            sapDocRef: null,
            investigatedBy: { name: null, email: "cara@example.com" },
            line: null,
          },
          {
            id: "var-local",
            varianceType: "missing",
            status: "approved_adjustment",
            description: null,
            createdAt: "2026-12-03T01:00:00.000Z",
            investigatedAt: null,
            investigationNotes: null,
            adjustmentRequestedAt: "2026-12-03T04:00:00.000Z",
            sapDocRef: "  ",
            investigatedBy: null,
            line: null,
          },
        ],
      }),
    );

    const posted = events.filter((event) => event.kind === "adjustment_posted");
    expect(posted.map((event) => event.message)).toEqual([
      "Adjustment posted",
      "Adjustment posted. Closed",
      "Adjustment posted. SAP document 4900123",
    ]);
    expect(posted.every((event) => !/pending sap/i.test(event.message))).toBe(
      true,
    );
    expect(posted.every((event) => !/confirmed/i.test(event.message))).toBe(
      true,
    );
    expect(
      events.find((event) => event.kind === "investigation")?.actorName,
    ).toBe("cara@example.com");
  });

  it("keeps the twelve newest events", () => {
    const lines = Array.from({ length: 15 }, (_, index) => ({
      id: `line-${index}`,
      status: "counted",
      expectedInCount: true,
      countedAt: new Date(Date.UTC(2026, 11, 2, 0, index)).toISOString(),
      countedStatusCode: null,
      notes: null,
      recounted: false,
      recountHistory: "",
      serialNumber: { serialNo: `SN-${index}` },
      model: { skuCode: "SKU", name: "TV", brand: null },
      countedBy: null,
    }));

    const events = buildStockCountActivity(session({ lines }));

    expect(events).toHaveLength(12);
    expect(events[0]?.message).toBe("Serial SN-14 counted");
    expect(events.some((event) => event.kind === "session_started")).toBe(
      false,
    );
  });

  it("adds session closed only when closedAt is stored", () => {
    const open = buildStockCountActivity(session());
    expect(open.map((event) => event.kind)).toEqual(["session_started"]);

    const closed = buildStockCountActivity(
      session({
        status: "closed",
        closedAt: "2026-12-04T00:00:00.000Z",
      }),
    );
    expect(closed.map((event) => event.kind)).toEqual([
      "session_closed",
      "session_started",
    ]);
  });
});
