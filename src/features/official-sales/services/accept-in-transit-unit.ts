import { statusUpdatedStamp } from "@/features/inventory/lib/status-updated-stamp";
import { lockSerialNumbers } from "@/features/inventory/services/serial-placement";
import { PULLOUT_WORKFLOW_CODE, TRANSFER_WORKFLOW_CODE } from "@/features/logistics/constants/workflow-codes";
import { finalizeDeliveryIfSettled } from "@/features/logistics/services/delivery-posting.service";
import { findOpenReturnLines, onOpenReturnError } from "@/features/logistics/services/delivery-settle";
import { findOpenTransferLines } from "@/features/logistics/services/delivery-transfer-open-lines";
import type { Prisma } from "@/lib/database/generated/prisma/client";

const CLOSED_TRANSFER_CODES: string[] = [
  TRANSFER_WORKFLOW_CODE.accepted,
  TRANSFER_WORKFLOW_CODE.rejected,
  TRANSFER_WORKFLOW_CODE.completed,
  TRANSFER_WORKFLOW_CODE.cancelled,
];

/**
 * Official Sales reports a unit the dealer has already sold, so a DIT unit did reach the
 * branch: accept it (DIT → STK) before the sale takes it. Units held by a transfer, reject
 * request or sent pull-out stay blocked, or that document could never be finished.
 */
export async function acceptInTransitUnit(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string;
    userId: string;
    serialNumberId: string;
    serialNo: string;
    branchId: string;
    ditCodeId: string;
    stkCodeId: string;
  },
): Promise<void> {
  const { tenantId, serialNumberId, serialNo, branchId } = input;
  const ids = [serialNumberId];
  await lockSerialNumbers(tx, ids);

  const [[unitTransfer], [returnRequest], pulloutLine, branchTransfer] = await Promise.all([
    findOpenTransferLines(tx, tenantId, ids),
    findOpenReturnLines(tx, tenantId, ids),
    // Not findSentOnPullout: a unit SAP redelivered after a pull-out is incoming again.
    tx.branchPulloutLine.findFirst({
      where: {
        serialNumberId,
        receivedAt: null,
        rejectedAt: null,
        redeliveryDeliveryId: null,
        pullout: {
          tenantId,
          statusCode: { code: { in: [PULLOUT_WORKFLOW_CODE.in_transit, PULLOUT_WORKFLOW_CODE.pulled_out] } },
        },
      },
      select: { id: true },
    }),
    tx.branchTransferLine.findFirst({
      where: {
        serialNumberId,
        decision: "pending",
        transfer: { tenantId, statusCode: { code: { notIn: CLOSED_TRANSFER_CODES } } },
      },
      select: { transfer: { select: { transferNo: true } } },
    }),
  ]);
  const transferNo = unitTransfer?.transferNo ?? branchTransfer?.transfer.transferNo;
  if (transferNo) throw new Error(`Unit ${serialNo} is on transfer ${transferNo}`);
  if (returnRequest) throw new Error(onOpenReturnError(returnRequest));
  if (pulloutLine) {
    throw new Error(`Unit ${serialNo} left the branch on a pull-out`);
  }

  const moved = await tx.branchInventory.updateMany({
    where: { tenantId, branchId, serialNumberId, statusCodeId: input.ditCodeId },
    data: {
      statusCodeId: input.stkCodeId,
      updatedById: input.userId,
      ...statusUpdatedStamp(input.ditCodeId, input.stkCodeId),
    },
  });
  if (moved.count !== 1) throw new Error("Inventory status changed during processing");

  const deliveries = await tx.branchDelivery.findMany({
    where: {
      tenantId,
      branchId,
      statusCode: { code: { in: ["pending", "partial"] } },
      lines: { some: { serialNumberId } },
    },
    select: { id: true },
  });
  for (const delivery of deliveries) {
    await finalizeDeliveryIfSettled(tx, tenantId, delivery.id);
  }

  await tx.serialNumberHistory.create({
    data: {
      tenantId,
      serialNumberId,
      txnType: "inv_acknowledgement",
      details: "Accepted by Official Sales import",
      status: "STK",
      createdById: input.userId,
    },
  });
}
