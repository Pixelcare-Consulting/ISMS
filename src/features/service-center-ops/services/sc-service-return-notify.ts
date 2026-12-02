import { notificationService } from "@/features/notifications/services/notification.service";
import { buildSalesPageHref } from "@/features/sales/utils/sales-page-href";
import { SC_RETURNS_PROCESS } from "@/features/service-center-ops/constants/sc-permissions";
import { prisma } from "@/lib/database/client";
import { logger } from "@/lib/shared/logger";

/**
 * Notifications for Service Returns / Replacements (Process V-b). The request is already
 * saved when these run, so a failure only logs.
 */

const NOTIFICATION_TYPE = "sc_service_return";

export function scServiceReturnHref(returnRequestId: string): string {
  return `/service-centers/returns?request=${encodeURIComponent(returnRequestId)}`;
}

/**
 * The CSR follows the request on the sale it was raised from: the branch sale, or for older
 * requests the sale encoded at the service center (Sales → Service Center tab).
 */
function csrTrackingHref(transactionNo: string, fromBranchSale: boolean): string {
  return buildSalesPageHref({ tab: fromBranchSale ? undefined : "service-center", q: transactionNo });
}

/** Users assigned to the service center whose role can process its service returns. */
async function listScProcessorIds(tenantId: string, serviceCenterId: string): Promise<string[]> {
  const rows = await prisma.aor.findMany({
    where: {
      tenantId,
      serviceCenterId,
      user: {
        deletedAt: null,
        userRoles: {
          some: {
            role: {
              tenantId,
              deletedAt: null,
              rolePermissions: { some: { permission: { slug: SC_RETURNS_PROCESS } } },
            },
          },
        },
      },
    },
    select: { userId: true },
    distinct: ["userId"],
    orderBy: { userId: "asc" },
  });
  return rows.map((row) => row.userId);
}

async function notifyUsers(input: {
  tenantId: string;
  actorUserId: string;
  userIds: string[];
  title: string;
  body: string;
  href: string;
  returnRequestId: string;
}): Promise<void> {
  const recipients = [...new Set(input.userIds)].filter((id) => id !== input.actorUserId);
  await Promise.all(
    recipients.map((userId) =>
      notificationService.createNotification({
        tenantId: input.tenantId,
        actorUserId: input.actorUserId,
        data: {
          audience: "USER",
          userId,
          type: NOTIFICATION_TYPE,
          title: input.title,
          body: input.body,
          href: input.href,
          metadata: { returnRequestId: input.returnRequestId },
        },
      }),
    ),
  );
}

function actionLabel(actionType: "return" | "replacement" | null | undefined): string {
  return actionType === "replacement" ? "Service Replacement" : "Service Return";
}

/** CSR sent a Service Return / Replacement: the service center's processors finish it. */
export async function notifyScServiceReturnRequested(input: {
  tenantId: string;
  actorUserId: string;
  returnRequestId: string;
  serviceCenterId: string;
  transactionNo: string;
  actionType: "return" | "replacement";
  serialNo: string | null;
}): Promise<void> {
  try {
    const userIds = await listScProcessorIds(input.tenantId, input.serviceCenterId);
    await notifyUsers({
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      userIds,
      title: `${actionLabel(input.actionType)} · ${input.transactionNo}`,
      body: `Finish the request for the returned unit${input.serialNo ? ` ${input.serialNo}` : ""}.`,
      href: scServiceReturnHref(input.returnRequestId),
      returnRequestId: input.returnRequestId,
    });
  } catch (error) {
    logger.warn(
      { tenantId: input.tenantId, returnRequestId: input.returnRequestId, err: error },
      "sc service return request notification failed",
    );
  }
}

/** The special order for a replacement arrived, or was rejected: back to the service center. */
export async function notifyScSpecialOrderOutcome(input: {
  tenantId: string;
  actorUserId: string;
  returnRequestId: string;
  serviceCenterId: string;
  transactionNo: string;
  orderNumber: string;
  outcome: "DELIVERED" | "REJECTED" | "CANCELLED";
}): Promise<void> {
  try {
    const userIds = await listScProcessorIds(input.tenantId, input.serviceCenterId);
    const delivered = input.outcome === "DELIVERED";
    await notifyUsers({
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      userIds,
      title: `Service Replacement · ${input.transactionNo}`,
      body: delivered
        ? `Special order ${input.orderNumber} arrived. The unit is held for this replacement.`
        : `Special order ${input.orderNumber} was ${input.outcome === "CANCELLED" ? "cancelled" : "rejected"}. Choose a replacement or raise another order.`,
      href: scServiceReturnHref(input.returnRequestId),
      returnRequestId: input.returnRequestId,
    });
  } catch (error) {
    logger.warn(
      { tenantId: input.tenantId, returnRequestId: input.returnRequestId, err: error },
      "sc special order notification failed",
    );
  }
}

/** The service center finished or rejected the request: tell the CSR who sent it. */
export async function notifyCsrScServiceReturnDecided(input: {
  tenantId: string;
  actorUserId: string;
  returnRequestId: string;
  requestedById: string;
  transactionNo: string;
  actionType: "return" | "replacement" | null;
  serviceCenterName: string;
  /** The request came from a branch sale (every new one does). */
  fromBranchSale: boolean;
  outcome: "COMPLETED" | "REJECTED";
  reason?: string | null;
}): Promise<void> {
  try {
    const completed = input.outcome === "COMPLETED";
    await notifyUsers({
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      userIds: [input.requestedById],
      title: `${actionLabel(input.actionType)} ${completed ? "completed" : "rejected"} · ${input.transactionNo}`,
      body: completed
        ? `${input.serviceCenterName} finished this request.`
        : `${input.serviceCenterName} rejected this request${input.reason ? `: ${input.reason}` : "."} The sale is open again.`,
      href: csrTrackingHref(input.transactionNo, input.fromBranchSale),
      returnRequestId: input.returnRequestId,
    });
  } catch (error) {
    logger.warn(
      { tenantId: input.tenantId, returnRequestId: input.returnRequestId, err: error },
      "sc service return decision notification failed",
    );
  }
}

/**
 * A request was cancelled (by the service center or the CSR): tell whoever did not cancel it,
 * the CSR who sent it and the service center's processors.
 */
export async function notifyScServiceReturnCancelled(input: {
  tenantId: string;
  actorUserId: string;
  returnRequestId: string;
  requestedById: string;
  serviceCenterId: string;
  transactionNo: string;
  actionType: "return" | "replacement" | null;
  fromBranchSale: boolean;
  reason: string;
}): Promise<void> {
  try {
    const title = `${actionLabel(input.actionType)} cancelled · ${input.transactionNo}`;
    const body = `This request was cancelled: ${input.reason} The unit is back to its status before the request and the sale is open again.`;
    const processorIds = await listScProcessorIds(input.tenantId, input.serviceCenterId);
    await Promise.all([
      notifyUsers({
        tenantId: input.tenantId,
        actorUserId: input.actorUserId,
        userIds: [input.requestedById],
        title,
        body,
        href: csrTrackingHref(input.transactionNo, input.fromBranchSale),
        returnRequestId: input.returnRequestId,
      }),
      notifyUsers({
        tenantId: input.tenantId,
        actorUserId: input.actorUserId,
        userIds: processorIds.filter((id) => id !== input.requestedById),
        title,
        body,
        href: scServiceReturnHref(input.returnRequestId),
        returnRequestId: input.returnRequestId,
      }),
    ]);
  } catch (error) {
    logger.warn(
      { tenantId: input.tenantId, returnRequestId: input.returnRequestId, err: error },
      "sc service return cancel notification failed",
    );
  }
}
