import { atrStatusAfterReturn } from "@/features/sales/constants/return-history-status";
import type { Prisma } from "@/lib/database/generated/prisma/client";

/**
 * A branch sale returns / replaces its lines one request at a time. `currentReturnRequestId`
 * points at the latest request; every request stays in `returnRequests`.
 */

type Tx = Pick<Prisma.TransactionClient, "branchSalesTransaction">;

/** What a sale line needs from every request on its sale to show its own status. */
export const saleLineReturnRequestsSelect = {
  orderBy: { createdAt: "desc" },
  select: {
    status: true,
    saleDetailId: true,
    actionType: true,
    documentType: { select: { name: true } },
  },
} as const satisfies Prisma.BranchSalesTransaction$returnRequestsArgs;

export const SALE_RETURN_IN_PROGRESS =
  "A return is already in progress on this sale. Finish, reject or cancel it first.";

/**
 * Makes `requestId` the sale's current request, but only if the current one is still the one
 * read before the transaction. A concurrent request on another line fails here.
 */
export async function claimSaleCurrentReturnRequest(
  tx: Tx,
  input: {
    saleId: string;
    expectedCurrentRequestId: string | null;
    requestId: string;
    notes: string | null;
  },
): Promise<void> {
  const claimed = await tx.branchSalesTransaction.updateMany({
    where: { id: input.saleId, currentReturnRequestId: input.expectedCurrentRequestId },
    data: {
      currentReturnRequestId: input.requestId,
      atrStatus: "reserve",
      notes: input.notes,
    },
  });
  if (claimed.count !== 1) throw new Error(SALE_RETURN_IN_PROGRESS);
}

/**
 * Sets the sale's ATR after a request completed: Closed once every line is returned or
 * replaced, otherwise Open so the remaining lines can still be returned.
 */
export async function settleSaleAtrAfterReturn(tx: Tx, saleId: string): Promise<"open" | "closed"> {
  const sale = await tx.branchSalesTransaction.findUniqueOrThrow({
    where: { id: saleId },
    select: {
      details: { select: { id: true } },
      returnRequests: { select: { status: true, saleDetailId: true } },
    },
  });
  const atrStatus = atrStatusAfterReturn(
    sale.details.map((detail) => detail.id),
    sale.returnRequests,
  );
  await tx.branchSalesTransaction.update({ where: { id: saleId }, data: { atrStatus } });
  return atrStatus;
}
