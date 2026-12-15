import type { Prisma } from "@/lib/database/generated/prisma/client";

export interface FirstPurchase {
  firstInvoiceDate: Date | null;
  firstInvoiceNo: string | null;
}

interface ReplacedSale {
  id: string;
  branchId: string;
  transactionNo: string;
  transactionDate: Date | null;
}

/**
 * Where the customer first bought the unit being replaced on this sale. When an earlier
 * replacement issued that unit to this sale (recorded on it, or a New Invoice replacement whose
 * invoice is this sale), its first purchase carries forward. Otherwise this sale is the first.
 */
export async function resolveFirstPurchase(
  tx: Pick<Prisma.TransactionClient, "salesReplacement">,
  input: { tenantId: string; originalSerialNumberId: string | null; sale: ReplacedSale },
): Promise<FirstPurchase> {
  const { sale } = input;
  const ownPurchase = { firstInvoiceDate: sale.transactionDate, firstInvoiceNo: sale.transactionNo };
  if (!input.originalSerialNumberId) return ownPurchase;

  const issuing = await tx.salesReplacement.findMany({
    where: { tenantId: input.tenantId, replacementSerialNumberId: input.originalSerialNumberId },
    orderBy: { createdAt: "desc" },
    select: {
      saleId: true,
      replacementBranchId: true,
      replacementInvoiceNo: true,
      originalInvoiceDate: true,
      originalInvoiceNo: true,
      firstInvoiceDate: true,
      firstInvoiceNo: true,
    },
  });
  const transactionNo = sale.transactionNo.trim();
  const issuedHere = issuing.find(
    (row) =>
      row.saleId === sale.id ||
      (row.replacementBranchId === sale.branchId &&
        row.replacementInvoiceNo?.trim() === transactionNo),
  );
  if (!issuedHere) return ownPurchase;

  // Rows written before first purchase was stored: their original invoice is the earliest known.
  if (!issuedHere.firstInvoiceDate && !issuedHere.firstInvoiceNo) {
    return {
      firstInvoiceDate: issuedHere.originalInvoiceDate,
      firstInvoiceNo: issuedHere.originalInvoiceNo,
    };
  }
  return {
    firstInvoiceDate: issuedHere.firstInvoiceDate,
    firstInvoiceNo: issuedHere.firstInvoiceNo,
  };
}
