"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createColumnHelper } from "@tanstack/react-table";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addScOrderingCustomerAction,
  addScOrderingWarehouseAction,
  removeScOrderingCustomerAction,
  removeScOrderingWarehouseAction,
  setPrimaryScOrderingCustomerAction,
  setPrimaryScOrderingWarehouseAction,
  updateScOrderingDefaultsAction,
} from "@/features/service-center-ordering/actions/sc-ordering-settings.actions";
import {
  SAP_CODE_MAX,
  SC_ORDERING_DEFAULT_LABELS,
  type ScOrderingDefaultKey,
} from "@/features/service-center-ordering/constants";
import { DataTable, type DataTableColumn, type DataTableFeatures } from "@/lib/data-table";

export interface ScOrderingCustomerRow {
  id: string;
  cardCode: string;
  cardName: string | null;
  isPrimary: boolean;
}

export interface ScOrderingWarehouseRow {
  id: string;
  warehouseCode: string;
  warehouseName: string | null;
  isPrimary: boolean;
}

type ActionResult = { error?: string };
type RunAction = (action: () => Promise<ActionResult>, success: string, after?: () => void) => void;

/** A SAP code row as the list shows it: customers and warehouses share one layout. */
interface CodeRow {
  id: string;
  code: string;
  name: string | null;
  isPrimary: boolean;
}

const codeColumn = createColumnHelper<DataTableFeatures, CodeRow>();

const DEFAULT_KEYS = Object.keys(SC_ORDERING_DEFAULT_LABELS) as ScOrderingDefaultKey[];

const DEFAULT_HINTS: Record<ScOrderingDefaultKey, string> = {
  branchCode: "Branch distribution rule on every line.",
  departmentCode: "Department distribution rule on every line.",
  cogsBranchCode: "COGS branch distribution rule on every line.",
};

/**
 * A SAP code list with one primary row: the order form preselects the primary, and the
 * code is checked against SAP when it is added.
 */
function PrimaryCodeList({
  rows,
  noun,
  title,
  description,
  emptyMessage,
  codeHeader,
  inputId,
  placeholder,
  canEdit,
  pending,
  run,
  onAdd,
  onSetPrimary,
  onRemove,
}: {
  rows: CodeRow[];
  /** "customer" or "warehouse", for messages. */
  noun: string;
  title: string;
  description: string;
  emptyMessage: string;
  codeHeader: string;
  inputId: string;
  placeholder: string;
  canEdit: boolean;
  pending: boolean;
  run: RunAction;
  onAdd: (code: string) => Promise<ActionResult>;
  onSetPrimary: (id: string) => Promise<ActionResult>;
  onRemove: (id: string) => Promise<ActionResult>;
}) {
  const [newCode, setNewCode] = useState("");

  const columns = useMemo(() => {
    const cols: DataTableColumn<CodeRow>[] = [
      codeColumn.accessor("code", {
        header: codeHeader,
        enableSorting: false,
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-2 font-medium">
            {row.original.code}
            {row.original.isPrimary ? <Badge variant="secondary">Primary</Badge> : null}
          </span>
        ),
      }),
      codeColumn.accessor("name", {
        header: "SAP name",
        enableSorting: false,
        cell: ({ row }) => row.original.name ?? "—",
        meta: { className: "text-muted-foreground" },
      }),
    ];
    if (canEdit) {
      cols.push(
        codeColumn.display({
          id: "actions",
          header: "",
          enableSorting: false,
          cell: ({ row }) => (
            <div className="flex justify-end gap-1">
              {row.original.isPrimary ? null : (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    run(
                      () => onSetPrimary(row.original.id),
                      `${row.original.code} is now the primary ${noun}`,
                    )
                  }
                >
                  Make primary
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                disabled={pending}
                aria-label={`Remove ${row.original.code}`}
                onClick={() => {
                  if (!confirm(`Remove ${row.original.code} from service center ordering?`)) return;
                  run(() => onRemove(row.original.id), `${row.original.code} removed`);
                }}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ),
          meta: { align: "end" },
        }),
      );
    }
    return cols;
    // `run` and the actions only close over stable setters, server actions and the router.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, pending]);

  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-sm font-medium">{title}</h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(row) => row.id}
        empty={rows.length === 0}
        emptyMessage={emptyMessage}
      />
      {canEdit ? (
        <>
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              const code = newCode.trim();
              if (!code) return;
              run(() => onAdd(code), `${code.toUpperCase()} added`, () => setNewCode(""));
            }}
          >
            <div className="space-y-2 sm:w-64">
              <Label htmlFor={inputId}>Add {noun} code</Label>
              <Input
                id={inputId}
                value={newCode}
                maxLength={SAP_CODE_MAX}
                placeholder={placeholder}
                onChange={(event) => setNewCode(event.target.value)}
                disabled={pending}
              />
            </div>
            <Button type="submit" variant="outline" disabled={pending || !newCode.trim()}>
              Add
            </Button>
          </form>
          <p className="text-xs text-muted-foreground">
            The code is checked against SAP {noun}s when you add it.
          </p>
        </>
      ) : null}
    </div>
  );
}

export function ServiceCenterOrderingPanel({
  customers,
  warehouses,
  defaults,
  canEdit,
}: {
  customers: ScOrderingCustomerRow[];
  warehouses: ScOrderingWarehouseRow[];
  defaults: Record<ScOrderingDefaultKey, string | null>;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<Record<ScOrderingDefaultKey, string>>(() =>
    Object.fromEntries(DEFAULT_KEYS.map((key) => [key, defaults[key] ?? ""])) as Record<
      ScOrderingDefaultKey,
      string
    >,
  );

  const run: RunAction = (action, success, after) => {
    startTransition(async () => {
      const result = await action();
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(success);
      after?.();
      router.refresh();
    });
  };

  return (
    <div className="space-y-8">
      <PrimaryCodeList
        rows={customers.map((row) => ({
          id: row.id,
          code: row.cardCode,
          name: row.cardName,
          isPrimary: row.isPrimary,
        }))}
        noun="customer"
        title="Customers"
        description="SAP customers a service center order can bill. The primary one is preselected on the order form."
        emptyMessage="No customers yet. Service center orders can't be created until one is added."
        codeHeader="Customer code"
        inputId="sc-ordering-customer"
        placeholder="e.g. CELG004"
        canEdit={canEdit}
        pending={pending}
        run={run}
        onAdd={addScOrderingCustomerAction}
        onSetPrimary={setPrimaryScOrderingCustomerAction}
        onRemove={removeScOrderingCustomerAction}
      />

      <PrimaryCodeList
        rows={warehouses.map((row) => ({
          id: row.id,
          code: row.warehouseCode,
          name: row.warehouseName,
          isPrimary: row.isPrimary,
        }))}
        noun="warehouse"
        title="Source warehouses"
        description="SAP warehouses a service center order can ship from. The order lists what SAP has available in the one chosen. The primary one is preselected."
        emptyMessage="No source warehouses yet. Service center orders can't be created until one is added."
        codeHeader="Warehouse code"
        inputId="sc-ordering-warehouse"
        placeholder="e.g. FWH14P1F"
        canEdit={canEdit}
        pending={pending}
        run={run}
        onAdd={addScOrderingWarehouseAction}
        onSetPrimary={setPrimaryScOrderingWarehouseAction}
        onRemove={removeScOrderingWarehouseAction}
      />

      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => updateScOrderingDefaultsAction(draft), "Service center ordering defaults saved");
        }}
      >
        <div>
          <h3 className="text-sm font-medium">SAP defaults</h3>
          <p className="text-sm text-muted-foreground">
            Codes as they are in SAP. Each order keeps the values it was created with. The service
            center itself goes in the Service Center column, and Business Type is always Outright.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {DEFAULT_KEYS.map((key) => (
            <div key={key} className="space-y-2">
              <Label htmlFor={`sc-ordering-${key}`}>{SC_ORDERING_DEFAULT_LABELS[key]}</Label>
              <Input
                id={`sc-ordering-${key}`}
                value={draft[key]}
                maxLength={SAP_CODE_MAX}
                onChange={(event) => setDraft((prev) => ({ ...prev, [key]: event.target.value }))}
                disabled={!canEdit || pending}
              />
              <p className="text-xs text-muted-foreground">{DEFAULT_HINTS[key]}</p>
            </div>
          ))}
        </div>
        {canEdit ? (
          <Button type="submit" disabled={pending}>
            Save defaults
          </Button>
        ) : null}
      </form>
    </div>
  );
}
