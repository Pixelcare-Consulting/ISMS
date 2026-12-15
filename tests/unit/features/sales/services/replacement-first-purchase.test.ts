import { resolveFirstPurchase } from "@/features/sales/services/replacement-first-purchase";

type IssuingRow = {
  saleId: string;
  replacementBranchId: string | null;
  replacementInvoiceNo: string | null;
  originalInvoiceDate: Date | null;
  originalInvoiceNo: string | null;
  firstInvoiceDate: Date | null;
  firstInvoiceNo: string | null;
};

function fakeTx(rows: IssuingRow[]) {
  const findMany = jest.fn().mockResolvedValue(rows);
  return { tx: { salesReplacement: { findMany } } as never, findMany };
}

const sale = {
  id: "sale-y",
  branchId: "branch-1",
  transactionNo: "SI-200",
  transactionDate: new Date("2026-12-01T00:00:00Z"),
};

const issuedByNewInvoice: IssuingRow = {
  saleId: "sale-x",
  replacementBranchId: "branch-1",
  replacementInvoiceNo: " SI-200 ",
  originalInvoiceDate: new Date("2026-11-01T00:00:00Z"),
  originalInvoiceNo: "SI-100",
  firstInvoiceDate: new Date("2026-10-01T00:00:00Z"),
  firstInvoiceNo: "SI-050",
};

describe("resolveFirstPurchase", () => {
  it("uses this sale when no replacement issued the unit here", async () => {
    const { tx } = fakeTx([{ ...issuedByNewInvoice, replacementInvoiceNo: "SI-999" }]);
    await expect(
      resolveFirstPurchase(tx, { tenantId: "t", originalSerialNumberId: "sn-1", sale }),
    ).resolves.toEqual({ firstInvoiceDate: sale.transactionDate, firstInvoiceNo: "SI-200" });
  });

  it("carries the first purchase forward from the replacement that issued the unit", async () => {
    const { tx } = fakeTx([issuedByNewInvoice]);
    await expect(
      resolveFirstPurchase(tx, { tenantId: "t", originalSerialNumberId: "sn-1", sale }),
    ).resolves.toEqual({
      firstInvoiceDate: new Date("2026-10-01T00:00:00Z"),
      firstInvoiceNo: "SI-050",
    });
  });

  it("matches a same-invoice replacement recorded on this sale", async () => {
    const { tx } = fakeTx([
      { ...issuedByNewInvoice, saleId: "sale-y", replacementBranchId: null, replacementInvoiceNo: null },
    ]);
    const result = await resolveFirstPurchase(tx, {
      tenantId: "t",
      originalSerialNumberId: "sn-1",
      sale,
    });
    expect(result.firstInvoiceNo).toBe("SI-050");
  });

  it("falls back to the issuing replacement's original invoice on older rows", async () => {
    const { tx } = fakeTx([{ ...issuedByNewInvoice, firstInvoiceDate: null, firstInvoiceNo: null }]);
    await expect(
      resolveFirstPurchase(tx, { tenantId: "t", originalSerialNumberId: "sn-1", sale }),
    ).resolves.toEqual({
      firstInvoiceDate: new Date("2026-11-01T00:00:00Z"),
      firstInvoiceNo: "SI-100",
    });
  });

  it("skips the lookup when the line has no serial", async () => {
    const { tx, findMany } = fakeTx([issuedByNewInvoice]);
    const result = await resolveFirstPurchase(tx, {
      tenantId: "t",
      originalSerialNumberId: null,
      sale,
    });
    expect(result.firstInvoiceNo).toBe("SI-200");
    expect(findMany).not.toHaveBeenCalled();
  });
});
