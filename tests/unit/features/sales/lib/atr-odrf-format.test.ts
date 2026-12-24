import {
  atrModelName,
  atrOdrfControlNo,
  atrOdrfInventoryType,
  atrValidUntil,
  formatAtrDate,
  formatOdrfDate,
  hotlineFromLetterhead,
  odrfModelCode,
  personWithEmail,
} from "@/features/sales/lib/atr-odrf-format";

describe("ATR / ODRF print text", () => {
  // 11 Dec 2026, 1:30 AM in Manila (still 10 Dec in UTC).
  const issuedAt = new Date("2026-12-10T17:30:00Z");

  it("writes dates in Manila time, in each form's style", () => {
    expect(formatAtrDate(issuedAt)).toBe("12/11/2026");
    expect(formatOdrfDate(new Date("2026-12-02T04:00:00Z"))).toBe("December 02, 2026");
    expect(formatAtrDate(null)).toBe("");
  });

  it("keeps the ATR valid for 15 days from issuance", () => {
    expect(formatAtrDate(atrValidUntil(issuedAt))).toBe("12/26/2026");
  });

  it("numbers both forms by Manila issue date and a four-digit daily running number", () => {
    expect(atrOdrfControlNo(new Date("2026-12-15T02:00:00Z"), 1)).toBe("261215-0001");
    expect(atrOdrfControlNo(new Date("2026-12-15T02:00:00Z"), 123)).toBe("261215-0123");
    expect(atrOdrfControlNo(new Date("2026-12-15T02:00:00Z"), 0)).toBe("261215-0001");
    // 16:30 UTC on Dec 14 is already Dec 15 in Manila.
    expect(atrOdrfControlNo(new Date("2026-12-14T16:30:00Z"), 7)).toBe("261215-0007");
  });

  it("prints good stock as Class A", () => {
    expect(atrOdrfInventoryType("STK")).toBe("CLASS A");
    expect(atrOdrfInventoryType("DEF")).toBe("DEFECTIVE");
  });

  it("prints the Inventory Type picked in Process Return over the stock status", () => {
    expect(atrOdrfInventoryType("STK", "CLASS_B")).toBe("CLASS B");
    expect(atrOdrfInventoryType("DEF", "CLASS_C")).toBe("CLASS C");
    expect(atrOdrfInventoryType("DEF", null)).toBe("DEFECTIVE");
    expect(atrOdrfInventoryType("STK", "UNKNOWN")).toBe("CLASS A");
  });

  it("names the model on the ATR and codes it on the ODRF", () => {
    const model = { skuCode: "55QUHW01", name: "SONIQUE SURF" };
    expect(atrModelName(model)).toBe("SONIQUE SURF");
    expect(odrfModelCode(model)).toBe("55QUHW01");
    expect(atrModelName({ skuCode: "55QUHW01", name: null })).toBe("55QUHW01");
    expect(odrfModelCode(null)).toBe("");
  });

  it("addresses a person by name and email", () => {
    expect(personWithEmail("MUÑOZ, RICHARD", "rmunoz@finden.com.ph")).toBe(
      "MUÑOZ, RICHARD (rmunoz@finden.com.ph)",
    );
    expect(personWithEmail(null, "cs@elgrade.com.ph")).toBe("cs@elgrade.com.ph");
    expect(personWithEmail("cs@elgrade.com.ph", "cs@elgrade.com.ph")).toBe("cs@elgrade.com.ph");
  });

  it("reads the hotline from the Company Settings header", () => {
    expect(
      hotlineFromLetterhead(["Lot 2 Block 1-A", "Tel. No.: (+632) 8875-5555 / Hotline (+632) 8835-6701"]),
    ).toBe("(+632) 8835-6701");
    expect(hotlineFromLetterhead(["Tel. No.: (+632) 8875-5555 / Fax No.: (+632) 8835-6710"])).toBe(
      "(+632) 8875-5555"
    );
    expect(hotlineFromLetterhead(["Tel. No.: (+632) 8875-5555", "Hotline (+632) 8835-6701"])).toBe(
      "(+632) 8835-6701"
    );
    expect(hotlineFromLetterhead(["Lot 2 Block 1-A", "Fax No.: (+632) 8835-6710"])).toBeNull();
  });
});
