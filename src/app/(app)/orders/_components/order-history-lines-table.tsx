"use client";

import { useMemo } from "react";

import {
  CompactLineTable,
  CompactModelCell,
  type CompactLineColumn,
} from "@/components/compact-line-table";
import { Badge } from "@/components/ui/badge";
import { worksheetTotalsLabel } from "@/features/orders/lib/order-worksheet-filters";
import { offShelfPlanLabel } from "@/features/orders/lib/worksheet-model-display";
import { formatPeso } from "@/utils/format-currency";

/** One model on an opened order. Amount is shown only when the order stored one. */
export interface OrderHistoryTableLine {
  id: string;
  skuCode: string;
  name: string;
  quantity: number;
  amount: number | null;
  /** Supply Planning's approved quantity. Shown on an approved order. */
  approvedQty?: number | null;
  /** Approved quantity times the price saved for this order. Null when that price was not kept. */
  approvedAmount?: number | null;
  /** False shows the "Not on Planogram" mark. Omitted shows nothing. */
  onPlanogram?: boolean;
}

export function OrderHistoryLinesTable({
  lines,
  showApproval = false,
}: {
  lines: OrderHistoryTableLine[];
  showApproval?: boolean;
}) {
  const showAmount = lines.some((line) => line.amount != null);
  const columns = useMemo(() => {
    const next: CompactLineColumn<OrderHistoryTableLine>[] = [
      {
        id: "model",
        header: "Model",
        cell: (line) => {
          const offPlan = line.onPlanogram == null ? null : offShelfPlanLabel(line.onPlanogram);
          return (
            <div className="min-w-0 space-y-1">
              <CompactModelCell code={line.skuCode} name={line.name} />
              {offPlan ? (
                <Badge
                  variant="outline"
                  className="border-amber-200 bg-amber-50 font-normal text-amber-800"
                >
                  {offPlan}
                </Badge>
              ) : null}
            </div>
          );
        },
      },
      {
        id: "quantity",
        header: "Quantity",
        align: "right",
        className: "w-28 tabular-nums",
        cell: (line) => line.quantity.toLocaleString(),
      },
    ];
    if (showAmount) {
      next.push({
        id: "amount",
        header: "Amount",
        align: "right",
        className: "w-36 tabular-nums",
        cell: (line) => (line.amount == null ? "—" : formatPeso(line.amount)),
      });
    }
    if (showApproval) {
      next.push(
        {
          id: "approvedQty",
          header: "Approved quantity",
          align: "right",
          className: "w-36 tabular-nums",
          cell: (line) => (line.approvedQty == null ? "—" : line.approvedQty.toLocaleString()),
        },
        {
          id: "approvedAmount",
          header: "Approved amount",
          align: "right",
          className: "w-40 tabular-nums",
          cell: (line) => (line.approvedAmount == null ? "—" : formatPeso(line.approvedAmount)),
        },
      );
    }
    return next;
  }, [showAmount, showApproval]);

  return (
    <CompactLineTable
      rows={lines}
      getRowId={(line) => line.id}
      columns={columns}
      searchText={(line) => [
        line.skuCode,
        line.name,
        String(line.quantity),
        line.approvedQty == null ? "" : String(line.approvedQty),
      ]}
      itemLabel="model"
      emptyMessage="No models on this order."
      noMatchMessage="No models match."
      summaryFor={(visible) => {
        const quantity = visible.reduce((sum, line) => sum + line.quantity, 0);
        const base = worksheetTotalsLabel(visible.length, quantity);
        const amounts = visible.map((line) => line.amount);
        const totalAmount =
          showAmount && amounts.every((amount) => amount != null)
            ? amounts.reduce((sum, amount) => sum + (amount ?? 0), 0)
            : null;
        const requested = totalAmount == null ? base : `${base} · ${formatPeso(totalAmount)}`;
        if (!showApproval) return requested;
        const approvedQty = visible.reduce((sum, line) => sum + (line.approvedQty ?? 0), 0);
        const approvedAmounts = visible.map((line) => line.approvedAmount);
        const totalApproved = approvedAmounts.every((amount) => amount != null)
          ? approvedAmounts.reduce((sum, amount) => sum + (amount ?? 0), 0)
          : null;
        const approved =
          totalApproved == null
            ? `Approved ${approvedQty.toLocaleString()}`
            : `Approved ${approvedQty.toLocaleString()} · ${formatPeso(totalApproved)}`;
        return `${requested} · ${approved}`;
      }}
    />
  );
}
