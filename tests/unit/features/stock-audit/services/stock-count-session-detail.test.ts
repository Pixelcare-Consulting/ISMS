import {
  shouldRefreshExpectedLines,
  toStockCountSessionDetailDto,
} from "@/features/stock-audit/services/stock-count-session-detail";

describe("shouldRefreshExpectedLines", () => {
  it("refreshes only in-progress sessions with no expected lines", () => {
    expect(
      shouldRefreshExpectedLines({
        status: "in_progress",
        lines: [{ expectedInCount: false }],
      }),
    ).toBe(true);
    expect(
      shouldRefreshExpectedLines({
        status: "in_progress",
        lines: [],
      }),
    ).toBe(true);
    expect(
      shouldRefreshExpectedLines({
        status: "in_progress",
        lines: [{ expectedInCount: true }],
      }),
    ).toBe(false);
    expect(
      shouldRefreshExpectedLines({
        status: "counting_complete",
        lines: [],
      }),
    ).toBe(false);
  });
});

describe("toStockCountSessionDetailDto", () => {
  it("maps stored session fields and a null linked request", () => {
    const countedAt = new Date("2026-12-02T08:30:00.000Z");
    const dto = toStockCountSessionDetailDto({
      id: "sess-1",
      sessionNo: "CNT-ABC",
      status: "in_progress",
      createdAt: new Date("2026-12-01T01:00:00.000Z"),
      closedAt: null,
      createdBy: { name: "Ana Cruz", email: "ana@example.com" },
      branch: { id: "br-1", name: "Makati", sapCode: "ABM001" },
      lines: [
        {
          id: "line-1",
          status: "counted",
          expectedInCount: true,
          countedAt,
          countedStatusCode: "STK",
          notes: "On the shelf",
          recountedFromRemark: "IN FILE NOT IN DU",
          recountedFromStatus: "STK",
          serialNumber: { serialNo: "SN-1" },
          model: {
            skuCode: "55QUHW01",
            name: "TV",
            brand: { name: "Devant" },
          },
          countedBy: { name: "Ben Reyes", email: "ben@example.com" },
        },
      ],
      recountedSerialNos: ["SN-1"],
      variances: [
        {
          id: "var-1",
          varianceType: "missing",
          status: "investigating",
          description: "Not on the floor",
          createdAt: new Date("2026-12-02T09:00:00.000Z"),
          investigatedAt: new Date("2026-12-02T10:00:00.000Z"),
          investigationNotes: "Asked the team leader",
          adjustmentRequestedAt: null,
          sapDocRef: null,
          investigatedBy: { name: "Cara Lim", email: "cara@example.com" },
          line: null,
        },
      ],
      monthlySirRequest: null,
    });

    expect(dto.id).toBe("sess-1");
    expect(dto.sessionNo).toBe("CNT-ABC");
    expect(dto.lines[0]).toMatchObject({
      recounted: true,
      recountHistory: "was IN FILE NOT IN DU, system STK",
    });
    expect(dto.createdAt).toBe("2026-12-01T01:00:00.000Z");
    expect(dto.closedAt).toBeNull();
    expect(dto.createdBy).toEqual({
      name: "Ana Cruz",
      email: "ana@example.com",
    });
    expect(dto.branch).toEqual({
      id: "br-1",
      name: "Makati",
      sapCode: "ABM001",
    });
    expect(dto.lines).toHaveLength(1);
    expect(dto.lines[0]?.serialNumber.serialNo).toBe("SN-1");
    expect(dto.lines[0]?.countedAt).toBe(countedAt.toISOString());
    expect(dto.lines[0]?.countedStatusCode).toBe("STK");
    expect(dto.lines[0]?.notes).toBe("On the shelf");
    expect(dto.variances[0]?.investigatedBy).toEqual({
      name: "Cara Lim",
      email: "cara@example.com",
    });
    expect(dto.variances[0]?.investigationNotes).toBe("Asked the team leader");
    expect(dto.monthlySirRequest).toBeNull();
  });
});
