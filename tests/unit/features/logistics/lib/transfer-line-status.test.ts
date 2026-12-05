import {
  TRANSFER_LINE_STATUS,
  transferLineStatus,
} from "@/features/logistics/lib/transfer-line-status";

describe("transferLineStatus", () => {
  it("shows the serial's own decision first", () => {
    expect(transferLineStatus("accepted", "in_transit")).toBe(TRANSFER_LINE_STATUS.RECEIVED);
    expect(transferLineStatus("rejected", "in_transit")).toBe(TRANSFER_LINE_STATUS.REJECTED);
    expect(transferLineStatus("accepted", "completed")).toBe(TRANSFER_LINE_STATUS.RECEIVED);
  });

  it("marks undecided serials rejected when the TL rejects the request", () => {
    expect(transferLineStatus("pending", "rejected")).toBe(TRANSFER_LINE_STATUS.REJECTED);
  });

  it("marks undecided serials cancelled when the transfer is cancelled", () => {
    expect(transferLineStatus("pending", "cancelled")).toBe(TRANSFER_LINE_STATUS.CANCELLED);
  });

  it("keeps open serials pending", () => {
    expect(transferLineStatus("pending", "pending_tl")).toBe(TRANSFER_LINE_STATUS.PENDING);
    expect(transferLineStatus("pending", "in_transit")).toBe(TRANSFER_LINE_STATUS.PENDING);
    expect(transferLineStatus(null, "in_transit")).toBe(TRANSFER_LINE_STATUS.PENDING);
  });
});
