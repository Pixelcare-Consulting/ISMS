import type { BranchOrderStatus, BranchOrderType } from "@prisma/client";

import {
  canAccessOrderType,
  hasOrderPermission,
} from "@/features/orders/constants/order-permissions";
import {
  getOrderQueueStatuses,
  isOwnOrdersOnly,
  mayViewOrder,
} from "@/features/orders/constants/order-workflow";
import type { OrderTypeScope } from "@/features/orders/lib/order-scope-where";

export const MANUAL_SPECIAL_TYPE_FILTERS = ["all", "manual", "special"] as const;

export type ManualSpecialTypeFilter = (typeof MANUAL_SPECIAL_TYPE_FILTERS)[number];

export type ManualSpecialOrderType = Exclude<OrderTypeScope["orderType"], "auto_replenish">;

const MANUAL_SPECIAL_ORDER_TYPES = ["manual", "special"] as const satisfies readonly ManualSpecialOrderType[];

export function parseManualSpecialTypeFilter(
  value: string | undefined,
): ManualSpecialTypeFilter {
  switch (value) {
    case "manual":
    case "special":
    case "all":
      return value;
    default:
      return "all";
  }
}

/** Types the viewer may open, narrowed by the All / Manual / Special filter. */
export function permittedManualSpecialTypes(
  permissions: string[] | undefined,
  filter: ManualSpecialTypeFilter,
): ManualSpecialOrderType[] {
  const wanted: readonly ManualSpecialOrderType[] =
    filter === "all" ? MANUAL_SPECIAL_ORDER_TYPES : [filter];
  return wanted.filter((orderType) => canAccessOrderType(permissions, orderType));
}

/**
 * Without "See everyone's orders" for a type, that type's scope only matches orders the
 * viewer created. Each type is limited on its own.
 */
function withOwnOrdersLimit(
  scopes: OrderTypeScope[],
  permissions: string[] | undefined,
  viewerUserId?: string,
): OrderTypeScope[] {
  if (!viewerUserId) return scopes;
  return scopes.map((scope) =>
    isOwnOrdersOnly(scope.orderType, permissions)
      ? { ...scope, createdById: viewerUserId }
      : scope,
  );
}

/**
 * Queue OR branches. Each type uses its own `getOrderQueueStatuses`, so one type's
 * "Edit while Pending SP" never shows the other type's pending_sp rows.
 * Special Pending SP stays an approver step for everyone else. The creator
 * still sees their own order at that step.
 * Without "See everyone's orders" a type is limited to `createdById`, including that step.
 */
export function manualSpecialQueueScopes(
  permissions: string[] | undefined,
  filter: ManualSpecialTypeFilter,
  viewerUserId?: string,
): OrderTypeScope[] {
  const scopes = permittedManualSpecialTypes(permissions, filter).map((orderType) => ({
    orderType,
    statuses: getOrderQueueStatuses(orderType, permissions, {
      includeDraft: hasOrderPermission(permissions, orderType, "create"),
    }),
  }));

  const withCreatorSpecial = appendCreatorSpecialPendingSp(scopes, viewerUserId);
  return [
    ...withOwnOrdersLimit(withCreatorSpecial, permissions, viewerUserId),
    ...convertedManualQueueScopes(permissions, filter, viewerUserId),
  ];
}

/**
 * A Manual order a Team Leader edited at Pending SP is saved as Special. Whoever saw it on
 * the Manual list (Edit while Pending SP, Supply Planning, the creating PS) keeps seeing it,
 * even without Special access. The "Manual" filter leaves it out when the viewer can open
 * Special orders, since it is listed under Special for them.
 */
function includesConvertedManual(
  permissions: string[] | undefined,
  filter: ManualSpecialTypeFilter,
): boolean {
  if (!canAccessOrderType(permissions, "manual")) return false;
  return filter !== "manual" || !canAccessOrderType(permissions, "special");
}

/** Manual's own creator limit, applied to Manual orders saved as Special. */
function convertedManualScope(
  statuses: BranchOrderStatus[] | undefined,
  permissions: string[] | undefined,
  viewerUserId?: string,
): OrderTypeScope {
  const ownOnly = viewerUserId && isOwnOrdersOnly("manual", permissions);
  return {
    orderType: "special",
    convertedFromType: "manual",
    ...(statuses ? { statuses } : {}),
    ...(ownOnly ? { createdById: viewerUserId } : {}),
  };
}

function convertedManualQueueScopes(
  permissions: string[] | undefined,
  filter: ManualSpecialTypeFilter,
  viewerUserId?: string,
): OrderTypeScope[] {
  if (!includesConvertedManual(permissions, filter)) return [];
  // The conversion happens at Pending SP, so drafts never apply.
  const statuses = getOrderQueueStatuses("manual", permissions).filter(
    (status) => status !== "draft",
  );
  const scopes =
    statuses.length > 0 ? [convertedManualScope(statuses, permissions, viewerUserId)] : [];
  // The Product Specialist who created it still sees it while Supply Planning decides.
  if (viewerUserId && !statuses.includes("pending_sp")) {
    scopes.push({
      orderType: "special",
      convertedFromType: "manual",
      statuses: ["pending_sp"],
      createdById: viewerUserId,
    });
  }
  return scopes;
}

function appendCreatorSpecialPendingSp(
  scopes: OrderTypeScope[],
  viewerUserId?: string,
): OrderTypeScope[] {
  if (!viewerUserId) return scopes;
  const special = scopes.find((scope) => scope.orderType === "special");
  if (!special || special.statuses?.includes("pending_sp")) return scopes;

  return [
    ...scopes,
    {
      orderType: "special",
      statuses: ["pending_sp"],
      createdById: viewerUserId,
    },
  ];
}

/**
 * History keeps today's status set: no status predicate. The OR only limits type.
 * Without "See everyone's orders" a type still only shows orders the viewer created.
 */
export function manualSpecialHistoryScopes(
  permissions: string[] | undefined,
  filter: ManualSpecialTypeFilter,
  viewerUserId?: string,
): OrderTypeScope[] {
  const scopes = permittedManualSpecialTypes(permissions, filter).map((orderType) => ({
    orderType,
  }));
  return [
    ...withOwnOrdersLimit(scopes, permissions, viewerUserId),
    ...(includesConvertedManual(permissions, filter)
      ? [convertedManualScope(undefined, permissions, viewerUserId)]
      : []),
  ];
}

/**
 * Whether the viewer may open this order: its type's access and creator limit. A Manual
 * order saved as Special may be opened as either type, so its creator and the Manual
 * list's viewers still can.
 */
export function mayOpenOrder(input: {
  orderType: BranchOrderType;
  convertedFromType: BranchOrderType | null;
  permissions: string[] | undefined;
  viewerUserId: string;
  createdById: string;
}): boolean {
  const types: BranchOrderType[] =
    input.orderType === "special" && input.convertedFromType === "manual"
      ? ["special", "manual"]
      : [input.orderType];
  return types.some(
    (orderType) =>
      canAccessOrderType(input.permissions, orderType) &&
      mayViewOrder({
        orderType,
        permissions: input.permissions,
        viewerUserId: input.viewerUserId,
        createdById: input.createdById,
      }),
  );
}

/** KPI cards follow the queue status set, in the existing status order. */
export function manualSpecialQueueStatusKeys(
  typeScopes: readonly OrderTypeScope[],
  statusOrder: readonly BranchOrderStatus[],
): BranchOrderStatus[] {
  const allowed = new Set<BranchOrderStatus>();
  for (const scope of typeScopes) {
    for (const status of scope.statuses ?? []) allowed.add(status);
  }
  return statusOrder.filter((status) => allowed.has(status));
}
