import {
  atrStatusAfterReturn,
  canRequestLineReturn,
  isCancellableReturnStatus,
  isReturnHistoryStatus,
  isScServiceOpenReturnStatus,
  lineReturnRequest,
  requestCoversLine,
  REPLACED_STATUS,
  RESERVE_ODRF_STATUS,
  RETURNED_STATUS,
  returnHistoryStatusRef,
  saleReturnSummaryRef,
  SERVICE_REPLACED_STATUS,
  SERVICE_RETURNED_STATUS,
} from "@/features/sales/constants/return-history-status";
import { parseSalesListStatusFilter } from "@/features/sales/constants/sales-list-status";

describe("returnHistoryStatusRef", () => {
  it.each(["pending_cs", "pending_tl", "approved", "completed"])(
    "keeps Returned while a return is %s",
    (status) => {
      expect(
        returnHistoryStatusRef(status, "Dealer Initiated Return", "return"),
      ).toMatchObject({
        code: "returned",
        name: RETURNED_STATUS,
      });
    },
  );

  it.each(["pending_cs", "pending_tl", "approved", "completed"])(
    "keeps Replaced while a replacement is %s",
    (status) => {
      expect(
        returnHistoryStatusRef(status, "Dealer Initiated Replacement", "replacement"),
      ).toMatchObject({
        code: "replaced",
        name: REPLACED_STATUS,
      });
    },
  );

  it.each(["pending_cs", "pending_tl", "approved", "completed"])(
    "keeps Service Returned for a service return while %s",
    (status) => {
      expect(
        returnHistoryStatusRef(status, "Service Return", "return"),
      ).toMatchObject({
        code: "service_returned",
        name: SERVICE_RETURNED_STATUS,
      });
    },
  );

  it.each(["pending_cs", "pending_tl", "approved", "completed"])(
    "keeps Service Replaced for a service replacement while %s",
    (status) => {
      expect(
        returnHistoryStatusRef(status, "Service Replacement", "replacement"),
      ).toMatchObject({
        code: "service_replaced",
        name: SERVICE_REPLACED_STATUS,
      });
    },
  );

  it("does not keep the return status after a rejection", () => {
    expect(returnHistoryStatusRef("rejected", "Branch Return", "return")).toBeNull();
    expect(returnHistoryStatusRef(null, "Branch Return", "return")).toBeNull();
  });

  it("opens an old combined status link with no filter", () => {
    expect(parseSalesListStatusFilter("returned_replaced")).toBeUndefined();
    expect(parseSalesListStatusFilter("service_returned_replaced")).toBeUndefined();
    expect(parseSalesListStatusFilter("returned")).toBe("RETURNED");
    expect(parseSalesListStatusFilter("replaced")).toBe("REPLACED");
  });
});

describe("service center steps (Process V-b)", () => {
  it.each(["pending_sc", "awaiting_stock"])(
    "shows Reserve ODRF while the service center has the unit (%s)",
    (status) => {
      expect(returnHistoryStatusRef(status, "Service Replacement", "replacement")).toEqual(
        RESERVE_ODRF_STATUS,
      );
      expect(isScServiceOpenReturnStatus(status)).toBe(true);
      expect(isReturnHistoryStatus(status)).toBe(true);
    },
  );

  it("keeps Service Returned once the service center completes it", () => {
    expect(returnHistoryStatusRef("completed", "Service Return", "return")).toMatchObject({
      name: SERVICE_RETURNED_STATUS,
    });
  });

  it("drops the return status when the service center rejects it", () => {
    expect(returnHistoryStatusRef("rejected", "Service Return", "return")).toBeNull();
    expect(isScServiceOpenReturnStatus("rejected")).toBe(false);
  });

  it("filters the sales list by Reserve ODRF", () => {
    expect(parseSalesListStatusFilter("odrf")).toBe("ODRF");
  });
});

describe("isCancellableReturnStatus", () => {
  it.each(["pending_cs", "pending_tl", "approved", "pending_sc", "awaiting_stock"])(
    "allows cancel at %s",
    (status) => {
      expect(isCancellableReturnStatus(status)).toBe(true);
    },
  );

  it.each(["completed", "rejected", "cancelled", null, undefined])("refuses cancel at %s", (status) => {
    expect(isCancellableReturnStatus(status)).toBe(false);
  });
});

describe("returning a multi-item sale one line at a time", () => {
  const line1 = { id: "line-1", serialNumberId: "serial-1" };
  const line2 = { id: "line-2", serialNumberId: "serial-2" };
  const lineIds = [line1.id, line2.id];

  it("lets another line be requested while this line's request is open", () => {
    for (const status of ["pending_cs", "pending_tl", "approved", "pending_sc", "awaiting_stock"]) {
      const requests = [{ status, saleDetailId: line1.id }];
      expect(canRequestLineReturn(requests, line1)).toBe(false);
      expect(canRequestLineReturn(requests, line2)).toBe(true);
    }
  });

  it("holds the ATR at Reserve while any line's request is open", () => {
    expect(
      atrStatusAfterReturn(lineIds, [
        { status: "completed", saleDetailId: line1.id },
        { status: "pending_tl", saleDetailId: line2.id },
      ]),
    ).toBe("reserve");
    expect(atrStatusAfterReturn(lineIds, [{ status: "approved", saleDetailId: line1.id }])).toBe("reserve");
  });

  it("keeps a returned or replaced line from being requested again, and leaves the others open", () => {
    const requests = [{ status: "completed", saleDetailId: line1.id }];
    expect(canRequestLineReturn(requests, line1)).toBe(false);
    expect(canRequestLineReturn(requests, line2)).toBe(true);
  });

  it("lets a line be requested again after its request was rejected or cancelled", () => {
    expect(canRequestLineReturn([{ status: "rejected", saleDetailId: line1.id }], line1)).toBe(true);
    expect(canRequestLineReturn([{ status: "cancelled", saleDetailId: line1.id }], line1)).toBe(true);
  });

  it("needs a serial on the line", () => {
    expect(canRequestLineReturn([], { id: "line-3", serialNumberId: null })).toBe(false);
  });

  it("treats an older request without a line as covering the whole sale", () => {
    const requests = [{ status: "completed", saleDetailId: null }];
    expect(canRequestLineReturn(requests, line2)).toBe(false);
    expect(atrStatusAfterReturn(lineIds, requests)).toBe("closed");
  });

  it("finds the line's own open or finished request, skipping rejected ones", () => {
    const requests = [
      { status: "pending_tl", saleDetailId: line2.id },
      { status: "rejected", saleDetailId: line1.id },
      { status: "completed", saleDetailId: line1.id },
    ];
    expect(lineReturnRequest(requests, line1.id)?.status).toBe("completed");
    expect(lineReturnRequest(requests, line2.id)?.status).toBe("pending_tl");
    expect(lineReturnRequest(requests, "line-3")).toBeNull();
  });

  it("closes the ATR only once every line is returned or replaced", () => {
    expect(atrStatusAfterReturn(lineIds, [{ status: "completed", saleDetailId: line1.id }])).toBe("open");
    expect(
      atrStatusAfterReturn(lineIds, [
        { status: "completed", saleDetailId: line1.id },
        { status: "rejected", saleDetailId: line2.id },
      ]),
    ).toBe("open");
    expect(
      atrStatusAfterReturn(lineIds, [
        { status: "completed", saleDetailId: line1.id },
        { status: "completed", saleDetailId: line2.id },
      ]),
    ).toBe("closed");
  });
});

describe("a same-invoice replacement puts a new unit on the line", () => {
  // Line 1 held serial-1; the replacement swapped serial-new onto it.
  const swapped = { id: "line-1", serialNumberId: "serial-new" };
  const other = { id: "line-2", serialNumberId: "serial-2" };
  const finishedSwap = {
    status: "completed",
    saleDetailId: swapped.id,
    returnedSerialNumberId: "serial-1",
    actionType: "replacement" as const,
  };

  it("lets the new unit be returned or replaced again", () => {
    expect(requestCoversLine(finishedSwap, swapped)).toBe(false);
    expect(lineReturnRequest([finishedSwap], swapped)).toBeNull();
    expect(canRequestLineReturn([finishedSwap], swapped)).toBe(true);
  });

  it("still blocks the line while its returned unit is on it (new invoice or service replacement)", () => {
    const kept = { id: "line-1", serialNumberId: "serial-1" };
    expect(canRequestLineReturn([finishedSwap], kept)).toBe(false);
  });

  it("blocks the new unit once its own request is open", () => {
    const again = { status: "pending_cs", saleDetailId: swapped.id, returnedSerialNumberId: "serial-new" };
    expect(lineReturnRequest([again, finishedSwap], swapped)?.status).toBe("pending_cs");
    expect(canRequestLineReturn([again, finishedSwap], swapped)).toBe(false);
  });

  it("keeps older requests without a recorded unit on their line", () => {
    expect(canRequestLineReturn([{ status: "completed", saleDetailId: swapped.id }], swapped)).toBe(false);
  });

  it("leaves the ATR open and adds nothing to the finished summary", () => {
    expect(atrStatusAfterReturn([swapped, other], [finishedSwap])).toBe("open");
    expect(saleReturnSummaryRef([swapped, other], [finishedSwap])).toBeNull();
    expect(
      atrStatusAfterReturn(
        [swapped, other],
        [finishedSwap, { status: "completed", saleDetailId: other.id, returnedSerialNumberId: "serial-2" }],
      ),
    ).toBe("open");
  });
});

describe("saleReturnSummaryRef", () => {
  const lineIds = ["line-1", "line-2", "line-3"];
  const service = { name: "Service Return" };

  it("is null until a line is finished", () => {
    expect(saleReturnSummaryRef(lineIds, [])).toBeNull();
    expect(saleReturnSummaryRef(lineIds, [{ status: "rejected", saleDetailId: "line-1" }])).toBeNull();
  });

  it("reads Partially Replaced while other lines are still sold", () => {
    expect(
      saleReturnSummaryRef(lineIds, [
        { status: "completed", saleDetailId: "line-1", actionType: "replacement" },
        { status: "cancelled", saleDetailId: "line-2", actionType: "return" },
      ]),
    ).toEqual({ code: "partially_replaced", name: "Partially Replaced", color: "violet" });
  });

  it("reads Partially Returned/Replaced for a mix", () => {
    expect(
      saleReturnSummaryRef(lineIds, [
        { status: "completed", saleDetailId: "line-1", actionType: "replacement" },
        { status: "completed", saleDetailId: "line-2", actionType: "return" },
      ])?.name,
    ).toBe("Partially Returned/Replaced");
  });

  it("drops Partially once every line is done", () => {
    expect(
      saleReturnSummaryRef(
        lineIds,
        lineIds.map((saleDetailId) => ({ status: "completed", saleDetailId, actionType: "return" as const })),
      ),
    ).toEqual({ code: "returned", name: RETURNED_STATUS, color: "violet" });
  });

  it("uses service wording only when every finished request was a service one", () => {
    expect(
      saleReturnSummaryRef(lineIds, [
        { status: "completed", saleDetailId: "line-1", actionType: "return", documentType: service },
      ])?.name,
    ).toBe(`Partially ${SERVICE_RETURNED_STATUS}`);
    expect(
      saleReturnSummaryRef(lineIds, [
        { status: "completed", saleDetailId: "line-1", actionType: "return", documentType: service },
        { status: "completed", saleDetailId: "line-2", actionType: "return" },
      ])?.name,
    ).toBe("Partially Returned");
  });
});
