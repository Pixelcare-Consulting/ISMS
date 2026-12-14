import { atrStatusAfterReturn, lineReturnRequest } from "@/features/sales/constants/return-history-status";
import type { Prisma } from "@/lib/database/generated/prisma/client";

/**
 * A branch sale returns / replaces its lines independently: each line can have its own open
 * request. `currentReturnRequestId` points at the latest request (list badge, sort, filters);
 * every request stays in `returnRequests`.
 */

type Tx = Pick<Prisma.TransactionClient, "branchSalesTransaction">;

/** What a sale line needs from every request on its sale to show its own status. */
export const saleLineReturnRequestsSelect = {
  orderBy: { createdAt: "desc" },
  select: {
    status: true,
    saleDetailId: true,
    returnedSerialNumberId: true,
    actionType: true,
    documentType: { select: { name: true } },
  },
} as const satisfies Prisma.BranchSalesTransaction$returnRequestsArgs;

/** The View details dialog also needs each request's own step actions (one set per open line). */
export const saleDetailReturnRequestsSelect = {
  orderBy: { createdAt: "asc" },
  select: {
    id: true,
    status: true,
    saleDetailId: true,
    returnedSerialNumberId: true,
    actionType: true,
    stockStatusCode: true,
    atrOdrfPdfPath: true,
    serviceModelId: true,
    serviceModel: { select: { skuCode: true, name: true } },
    documentType: { select: { name: true } },
  },
} as const satisfies Prisma.BranchSalesTransaction$returnRequestsArgs;

export const LINE_RETURN_IN_PROGRESS =
  "This item already has a return or replacement. Finish, reject or cancel it first.";

/**
 * Registers a freshly created request on its sale: it becomes the sale's latest request and the
 * ATR goes to Reserve. Lines are requested independently, so another line's open request is
 * fine; only a second request on the same line is refused.
 */
export async function claimSaleReturnRequest(
  tx: Tx,
  input: {
    saleId: string;
    saleDetailId: string;
    requestId: string;
    summaryNote: string;
  },
): Promise<void> {
  const sale = await tx.branchSalesTransaction.findUniqueOrThrow({
    where: { id: input.saleId },
    select: {
      notes: true,
      details: { where: { id: input.saleDetailId }, select: { id: true, serialNumberId: true } },
      returnRequests: {
        select: { id: true, status: true, saleDetailId: true, returnedSerialNumberId: true },
      },
    },
  });
  // Only a request on the unit the line holds now blocks it; a replaced unit's request does not.
  const sameLine = lineReturnRequest(
    sale.returnRequests.filter((request) => request.id !== input.requestId),
    sale.details[0] ?? input.saleDetailId,
  );
  if (sameLine) throw new Error(LINE_RETURN_IN_PROGRESS);
  await tx.branchSalesTransaction.update({
    where: { id: input.saleId },
    data: {
      currentReturnRequestId: input.requestId,
      atrStatus: "reserve",
      notes: [sale.notes, input.summaryNote].filter(Boolean).join("\n"),
    },
  });
}

/**
 * Sets the sale's ATR after a request ended (completed, rejected or cancelled): Reserve while
 * another line's request is still open, Closed once every line is returned or replaced,
 * otherwise Open so the remaining lines can still be returned. A same-invoice replacement
 * leaves its line Open: the new unit on it is sold and can be returned again.
 */
export async function settleSaleAtrAfterReturn(
  tx: Tx,
  saleId: string,
): Promise<"open" | "closed" | "reserve"> {
  const sale = await tx.branchSalesTransaction.findUniqueOrThrow({
    where: { id: saleId },
    select: {
      details: { select: { id: true, serialNumberId: true } },
      returnRequests: { select: { status: true, saleDetailId: true, returnedSerialNumberId: true } },
    },
  });
  const atrStatus = atrStatusAfterReturn(sale.details, sale.returnRequests);
  await tx.branchSalesTransaction.update({ where: { id: saleId }, data: { atrStatus } });
  return atrStatus;
}
