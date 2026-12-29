import { notFound, redirect } from "next/navigation";

import { EditOrderForm } from "@/app/(app)/orders/_components/edit-order-form";
import {
  hasOrderPermission,
  orderTypeAccessPermissions,
} from "@/features/orders/constants/order-permissions";
import { canEditOrderLines, isOrderEditable } from "@/features/orders/constants/order-workflow";
import { canEditPastMaxQty } from "@/features/orders/lib/edit-order-lines";
import { getSubmittedOrderSummary } from "@/features/orders/services/order-history-detail";
import { requireAnyPermission } from "@/lib/auth/permissions";

/** Edit a Manual or Special order on the Create Order layout. */
export default async function EditOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await requireAnyPermission([
    ...orderTypeAccessPermissions("manual"),
    ...orderTypeAccessPermissions("special"),
  ]);
  const order = await getSubmittedOrderSummary(id);
  if (!order) notFound();

  const permissions = session.user.permissions;
  const editable =
    isOrderEditable(order.status) &&
    canEditOrderLines({
      status: order.status,
      orderType: order.orderType,
      permissions,
      hasCreatePermission: hasOrderPermission(permissions, order.orderType, "create"),
    });
  if (!editable) redirect(`/orders/manual/submitted/${order.id}`);
  const canCreateSpecial = hasOrderPermission(permissions, "special", "create");

  return (
    <EditOrderForm
      order={{
        id: order.id,
        orderNumber: order.orderNumber,
        orderType: order.orderType,
        status: order.status,
        branchId: order.branchId,
        branchName: order.branchName,
        brandId: order.brandId,
        dealerName: order.dealerName,
        paymentLabel: order.paymentLabel,
        notes: order.notes,
        createdByName: order.createdByName,
        lines: order.lines.map((line) => ({
          modelId: line.modelId,
          skuCode: line.skuCode,
          quantity: line.quantity,
          note: line.note,
          poNumber: line.poNumber,
        })),
      }}
      canAddExtraItems={canCreateSpecial}
      canExceedMaxQty={canEditPastMaxQty({ status: order.status, canCreateSpecial })}
      backHref={`/orders/manual?type=${order.orderType}`}
    />
  );
}
