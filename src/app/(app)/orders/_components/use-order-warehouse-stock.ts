"use client";

import { useEffect, useMemo, useState } from "react";
import type { BranchOrderType } from "@prisma/client";

import {
  getOrderWarehouseStockAction,
  listInStockSkusForOrderAction,
} from "@/features/orders/actions/order.actions";

type StockStatus = "READ" | "NOT_CONFIGURED" | "UNREADABLE";

/**
 * SKUs the request's source warehouse has in stock. Quantities stay on the server.
 * `inStockSkus` is null until SAP answers, and when it could not be read.
 */
export function useRequestWarehouseStock(input: {
  branchId: string;
  orderType: BranchOrderType;
  orderId?: string;
}) {
  const { branchId, orderType, orderId } = input;
  const [loaded, setLoaded] = useState<{
    key: string;
    status: StockStatus;
    skus: string[];
  } | null>(null);
  const key = [branchId, orderType, orderId ?? ""].join("|");

  useEffect(() => {
    if (!branchId) return;
    let cancelled = false;
    void listInStockSkusForOrderAction({ branchId, orderType, orderId })
      .catch(() => ({ status: "UNREADABLE" as const }))
      .then((result) => {
        if (cancelled) return;
        setLoaded({
          key,
          status: result.status,
          skus: result.status === "READ" ? result.skus : [],
        });
      });
    return () => {
      cancelled = true;
    };
  }, [branchId, key, orderId, orderType]);

  const current = branchId && loaded?.key === key ? loaded : null;
  const inStockSkus = useMemo(
    () => (current?.status === "READ" ? new Set(current.skus) : null),
    [current],
  );
  return { inStockSkus, unreadable: current?.status === "UNREADABLE" };
}

/** Available quantity per SKU in the source warehouse Supply Planning has picked. */
export function useOrderWarehouseStock(input: {
  enabled: boolean;
  orderId: string;
  warehouseId: string;
}) {
  const { orderId, warehouseId } = input;
  const enabled = input.enabled && Boolean(orderId && warehouseId);
  const [loaded, setLoaded] = useState<{
    key: string;
    status: StockStatus;
    availableBySku: Record<string, number> | null;
  } | null>(null);
  const key = [orderId, warehouseId].join("|");

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void getOrderWarehouseStockAction(orderId, warehouseId)
      .catch(() => ({ status: "UNREADABLE" as const }))
      .then((result) => {
        if (cancelled) return;
        setLoaded({
          key,
          status: result.status,
          availableBySku: result.status === "READ" ? result.availableBySku : null,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, key, orderId, warehouseId]);

  const current = enabled && loaded?.key === key ? loaded : null;
  return {
    availableBySku: current?.availableBySku ?? null,
    loading: enabled && !current,
    status: current?.status ?? null,
  };
}
