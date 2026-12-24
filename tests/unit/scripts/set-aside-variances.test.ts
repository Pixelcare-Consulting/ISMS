import { setAsideAction } from "../../../scripts/set-aside-variances";

const candidate = (line: object, varianceType = "missing", description: string | null = null) => ({
  varianceType,
  description,
  line: {
    notes: null,
    countedAt: null,
    countedStatusCode: null,
    openedStatus: "STK",
    liveStatus: "STK",
    ...line,
  },
});
const mismatch = (system: string, counted: string) =>
  candidate(
    { notes: `IN FILE NOT IN ${counted}`, countedAt: new Date(), countedStatusCode: counted },
    "status_mismatch",
    `System ${system}; P-COUNT ${counted}`,
  );

describe("cleanup of old RSV, sold and pulled-out variances", () => {
  it("tags reserved units RSV, even after they were released", () => {
    expect(setAsideAction(candidate({ notes: "RSV NOT IN FILE" }))).toBe("reserve");
    expect(setAsideAction(mismatch("RSV", "DEF"))).toBe("reserve");
  });

  it.each(["SLD", "OFS", "FPO", "PO"])("takes an uncounted %s unit off the count", (code) => {
    expect(setAsideAction(candidate({ notes: `${code} NOT IN FILE` }))).toBe("exclude");
  });

  it("without a note, needs the same outcome when the count opened and now", () => {
    expect(setAsideAction(candidate({ openedStatus: "RSV", liveStatus: "RSV" }))).toBe("reserve");
    expect(setAsideAction(candidate({ openedStatus: "FPO", liveStatus: "PO" }))).toBe("exclude");
    expect(setAsideAction(candidate({ openedStatus: "STK", liveStatus: "SLD" }))).toBeNull();
    expect(setAsideAction(candidate({ openedStatus: "RSV", liveStatus: null }))).toBeNull();
  });

  it("keeps real variances", () => {
    expect(setAsideAction(candidate({ notes: "STK NOT IN FILE", liveStatus: "RSV" }))).toBeNull();
    expect(setAsideAction(candidate({ notes: "DIT NOT IN FILE" }))).toBeNull();
    expect(setAsideAction(candidate({}))).toBeNull();
    expect(setAsideAction(mismatch("SLD", "STK"))).toBeNull();
    expect(setAsideAction(mismatch("STK", "RSV"))).toBeNull();
    expect(setAsideAction(candidate({ notes: "IN FILE NOT IN STK" }, "surplus"))).toBeNull();
    expect(
      setAsideAction({ varianceType: "missing", description: null, line: null }),
    ).toBeNull();
  });
});
