"use client";

import { useEffect, useState } from "react";

import { listOrderSourceWarehousesAction } from "@/features/orders/actions/order.actions";

export interface OrderSourceWarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface Loaded {
  orderId: string;
  options: OrderSourceWarehouseOption[];
  defaultId: string | null;
  /** The branch's warehouse from master data. */
  branchDefaultId: string | null;
  error: string | null;
}

/** Source warehouse choices for Supply Planning, loaded when the review opens. */
export function useOrderSourceWarehouses(input: { enabled: boolean; orderId: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!input.enabled || !input.orderId) return;
    let cancelled = false;
    const orderId = input.orderId;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      const result = await listOrderSourceWarehousesAction(orderId);
      if (cancelled) return;
      setLoaded(
        "error" in result
          ? {
              orderId,
              options: [],
              defaultId: null,
              branchDefaultId: null,
              error: result.error ?? "Failed to load source warehouses",
            }
          : {
              orderId,
              options: result.options,
              defaultId: result.defaultId,
              branchDefaultId: result.branchDefaultId,
              error: null,
            },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [input.enabled, input.orderId]);

  const ready = input.enabled && loaded?.orderId === input.orderId;
  return {
    options: ready ? loaded.options : [],
    defaultId: ready ? loaded.defaultId : null,
    branchDefaultId: ready ? loaded.branchDefaultId : null,
    loading: input.enabled && !ready,
    error: ready ? loaded.error : null,
  };
}
