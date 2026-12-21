import { isOldInTransitVariance, sessionIsSettled } from "../../../scripts/in-transit-variances";

const candidate = (line: object, varianceType = "missing") => ({
  varianceType,
  line: {
    notes: null,
    countedAt: null,
    countedStatusCode: null,
    openedStatus: "DIT",
    liveStatus: "DIT",
    ...line,
  },
});

describe("cleanup of old in-transit variances", () => {
  it("picks units the upload marked DIT, even after they arrived", () => {
    expect(isOldInTransitVariance(candidate({ notes: "DIT NOT IN FILE" }))).toBe(true);
    expect(
      isOldInTransitVariance(candidate({ notes: "DIT NOT IN FILE", liveStatus: "STK" })),
    ).toBe(true);
  });

  it("without a note, needs DIT when the count opened and now", () => {
    expect(isOldInTransitVariance(candidate({}))).toBe(true);
    expect(isOldInTransitVariance(candidate({ openedStatus: null }))).toBe(false);
    expect(isOldInTransitVariance(candidate({ liveStatus: "STK" }))).toBe(false);
  });

  it("keeps real variances", () => {
    expect(isOldInTransitVariance(candidate({ notes: "STK NOT IN FILE" }))).toBe(false);
    expect(
      isOldInTransitVariance(
        candidate({ notes: "IN FILE NOT IN STK", countedStatusCode: "STK" }, "status_mismatch"),
      ),
    ).toBe(false);
    expect(isOldInTransitVariance(candidate({ countedAt: new Date() }))).toBe(false);
    expect(isOldInTransitVariance({ varianceType: "missing", line: null })).toBe(false);
  });

  it("settles a count only when nothing is left to decide", () => {
    expect(sessionIsSettled([])).toBe(true);
    expect(sessionIsSettled(["closed", "rejected"])).toBe(true);
    expect(sessionIsSettled(["rejected", "open"])).toBe(false);
  });
});
