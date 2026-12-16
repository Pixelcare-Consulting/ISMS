import {
  formatSaleLineHint,
  formatWasReplacedLine,
  replacementForLine,
  replacementModelText,
  replacementPairFromSerials,
  wasLineForReplacement,
} from "@/features/sales/utils/replacement-unit-label";

const originalSerial = {
  serialNo: "OLD-100",
  model: {
    skuCode: "QA55",
    name: "Crystal",
    brand: { name: "Samsung" },
  },
};

describe("replacement unit labels", () => {
  it("joins brand and model, and keeps whichever one exists", () => {
    expect(replacementModelText("Samsung", "QA55")).toBe("Samsung QA55");
    expect(replacementModelText(null, "QA55")).toBe("QA55");
    expect(replacementModelText("Samsung", "  ")).toBe("Samsung");
    expect(replacementModelText("  ", null)).toBeNull();
  });

  it("formats the muted sale-line sentence and omits a missing part", () => {
    expect(formatSaleLineHint({ model: "Samsung QA55", serial: "OLD-100" })).toBe(
      "Sale line · Samsung QA55 · SN OLD-100",
    );
    expect(formatSaleLineHint({ model: "Samsung QA55", serial: null })).toBe(
      "Sale line · Samsung QA55",
    );
    expect(formatSaleLineHint({ model: null, serial: "OLD-100" })).toBe(
      "Sale line · SN OLD-100",
    );
    expect(formatSaleLineHint({ model: "  ", serial: "" })).toBeNull();
  });

  it("formats the Was line and omits a missing part", () => {
    expect(formatWasReplacedLine({ model: "Samsung QA55", serial: "OLD-100" })).toBe(
      "Was Samsung QA55 · SN OLD-100",
    );
    expect(formatWasReplacedLine({ model: "Samsung QA55", serial: null })).toBe(
      "Was Samsung QA55",
    );
    expect(formatWasReplacedLine({ model: null, serial: "OLD-100" })).toBe(
      "Was SN OLD-100",
    );
    expect(formatWasReplacedLine({ model: null, serial: "  " })).toBeNull();
  });

  it("prints the Was line only for the line that holds the new serial on that invoice", () => {
    const replacements = [
      {
        replacementInvoiceNo: "TRN-1",
        originalSerialNumber: originalSerial,
        replacementSerialNumber: { id: "serial-new" },
      },
      {
        replacementInvoiceNo: "TRN-NEW",
        originalSerialNumber: originalSerial,
        replacementSerialNumber: { id: "serial-other-sale" },
      },
    ];

    expect(
      wasLineForReplacement(
        replacementForLine({
        lineSerialNumberId: "serial-new",
        transactionNo: "TRN-1",
        replacements,
      }),
      ),
    ).toBe("Was Samsung QA55 · SN OLD-100");

    expect(
      wasLineForReplacement(
        replacementForLine({
        lineSerialNumberId: "serial-other-sale",
        transactionNo: "TRN-1",
        replacements,
      }),
      ),
    ).toBeNull();

    expect(
      wasLineForReplacement(
        replacementForLine({
        lineSerialNumberId: "serial-sibling",
        transactionNo: "TRN-1",
        replacements,
      }),
      ),
    ).toBeNull();
  });

  it("takes the latest replacement when a unit was issued twice on one invoice", () => {
    const issued = (transactedAt: Date) => ({
      replacementInvoiceNo: "TRN-1",
      originalSerialNumber: originalSerial,
      replacementSerialNumber: { id: "serial-new" },
      transactedAt,
    });
    const latest = issued(new Date("2026-12-10T00:00:00Z"));

    expect(
      replacementForLine({
        lineSerialNumberId: "serial-new",
        transactionNo: "TRN-1",
        replacements: [issued(new Date("2026-12-01T00:00:00Z")), latest],
      }),
    ).toBe(latest);
  });
});

describe("replacementPairFromSerials", () => {
  const serials = {
    originalSerialNumber: originalSerial,
    replacementSerialNumber: { serialNo: "NEW-200", model: null },
  };

  it("uses the stored original invoice date as the DOP", () => {
    const pair = replacementPairFromSerials({
      ...serials,
      originalInvoiceDate: new Date("2026-10-01T00:00:00Z"),
      sale: { transactionDate: new Date("2026-11-01T00:00:00Z") },
    });
    expect(pair?.originalPurchasedAt).toBe("2026-10-01T00:00:00.000Z");
  });

  it("falls back to the original sale's transaction date", () => {
    const pair = replacementPairFromSerials({
      ...serials,
      originalInvoiceDate: null,
      sale: { transactionDate: new Date("2026-11-01T00:00:00Z") },
    });
    expect(pair?.originalPurchasedAt).toBe("2026-11-01T00:00:00.000Z");
  });

  it("leaves the DOP empty when neither date is known", () => {
    expect(replacementPairFromSerials(serials)?.originalPurchasedAt).toBeNull();
  });
});
