"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { getScOrderSetupAction } from "@/features/service-center-ordering/actions/sc-ordering-settings.actions";
import {
  SC_ORDER_WAREHOUSE_LABEL,
  SC_ORDERING_NOT_SET_UP,
} from "@/features/service-center-ordering/constants";
import { listScCentersForOpsAction } from "@/features/service-center-ops/actions/sc-inventory.actions";

export const SC_ORDERS_HREF = "/service-centers/orders";
export const SC_NEW_ORDER_HREF = "/service-centers/orders/new";

/**
 * Who a service-center order is for and where it ships from: the center, the SAP customer
 * the Sales Order bills, and the source warehouse.
 */
export interface ScOrderSetupChoice {
  serviceCenterId: string;
  cardCode: string;
  warehouseCode: string;
}

/** The create page URL that opens straight on the order for `choice`. */
export function scOrderSetupHref(choice: ScOrderSetupChoice): string {
  const params = new URLSearchParams({
    serviceCenterId: choice.serviceCenterId,
    cardCode: choice.cardCode,
    warehouseCode: choice.warehouseCode,
    ready: "1",
  });
  return `${SC_NEW_ORDER_HREF}?${params.toString()}`;
}

export type ScOrderSetup = Awaited<ReturnType<typeof getScOrderSetupAction>>;
export type ScCenterRow = Awaited<ReturnType<typeof listScCentersForOpsAction>>[number];

/** Why a service-center order can't be set up yet, or null. */
export function scOrderSetupBlock(setup: ScOrderSetup | null): string | null {
  if (!setup) return null;
  if (setup.customers.length === 0 || setup.warehouses.length === 0) return SC_ORDERING_NOT_SET_UP;
  return null;
}

/** The code `value` names, or the primary row's when it is empty. */
function primaryOr<T extends { isPrimary: boolean }>(
  rows: T[],
  value: string,
  code: (row: T) => string,
): string {
  if (value) return value;
  const primary = rows.find((row) => row.isPrimary);
  return primary ? code(primary) : "";
}

export function primaryCardCode(setup: ScOrderSetup | null, cardCode = ""): string {
  return primaryOr(setup?.customers ?? [], cardCode, (row) => row.cardCode);
}

export function primaryWarehouseCode(setup: ScOrderSetup | null, warehouseCode = ""): string {
  return primaryOr(setup?.warehouses ?? [], warehouseCode, (row) => row.warehouseCode);
}

/** "FWH14P1F · PASIG 1ST FLR WAREHOUSE", or the code alone when SAP gave no name. */
export function warehouseLabel(warehouse: { warehouseCode: string; warehouseName: string | null }) {
  return [warehouse.warehouseCode, warehouse.warehouseName].filter(Boolean).join(" · ");
}

/** Service centers in the user's scope plus the ordering customers, loaded while `enabled`. */
export function useScOrderSetup(enabled: boolean) {
  const [centers, setCenters] = useState<ScCenterRow[]>([]);
  const [setup, setSetup] = useState<ScOrderSetup | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void Promise.all([listScCentersForOpsAction(), getScOrderSetupAction()]).then(
      ([centerRows, setupData]) => {
        if (cancelled) return;
        setCenters(centerRows);
        setSetup(setupData);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return { loaded: setup !== null, centers, setup };
}

export function ServiceCenterSetupFields({
  centers,
  setup,
  serviceCenterId,
  cardCode,
  warehouseCode,
  onServiceCenterChange,
  onCardCodeChange,
  onWarehouseCodeChange,
}: {
  centers: ScCenterRow[];
  setup: ScOrderSetup;
  serviceCenterId: string;
  /** Empty means the primary customer. */
  cardCode: string;
  /** Empty means the primary warehouse. */
  warehouseCode: string;
  onServiceCenterChange: (id: string) => void;
  onCardCodeChange: (code: string) => void;
  onWarehouseCodeChange: (code: string) => void;
}) {
  const block = scOrderSetupBlock(setup);
  if (block) {
    return (
      <p className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-xs text-destructive">
        {block}
      </p>
    );
  }
  return (
    <>
      <SearchableSelect
        label="Service center"
        className="w-full"
        options={centers.map((center) => ({
          id: center.id,
          label: center.name,
          description: center.sapCode,
        }))}
        value={serviceCenterId}
        onChange={onServiceCenterChange}
        placeholder="Select service center…"
        searchPlaceholder="Search service centers…"
        emptyMessage="No active service centers you can order for."
      />
      <SearchableSelect
        label="Customer (SAP)"
        className="w-full"
        options={setup.customers.map((customer) => ({
          id: customer.cardCode,
          label: customer.cardCode,
          description: [customer.cardName, customer.isPrimary ? "Primary" : null]
            .filter(Boolean)
            .join(" · "),
        }))}
        value={primaryCardCode(setup, cardCode)}
        onChange={onCardCodeChange}
        placeholder="Select customer…"
        searchPlaceholder="Search customers…"
      />
      <SearchableSelect
        label={SC_ORDER_WAREHOUSE_LABEL}
        className="w-full"
        options={setup.warehouses.map((warehouse) => ({
          id: warehouse.warehouseCode,
          label: warehouse.warehouseCode,
          description: [warehouse.warehouseName, warehouse.isPrimary ? "Primary" : null]
            .filter(Boolean)
            .join(" · "),
        }))}
        value={primaryWarehouseCode(setup, warehouseCode)}
        onChange={onWarehouseCodeChange}
        placeholder="Select warehouse…"
        searchPlaceholder="Search warehouses…"
      />
    </>
  );
}

/**
 * The setup popup for a service-center order: the center, the SAP customer it bills, and
 * the warehouse it ships from.
 */
export function ScOrderSetupDialog({
  open,
  centers,
  setup,
  initialServiceCenterId = "",
  initialCardCode = "",
  initialWarehouseCode = "",
  onOpenChange,
  onContinue,
}: {
  open: boolean;
  centers: ScCenterRow[];
  /** Null while loading. */
  setup: ScOrderSetup | null;
  initialServiceCenterId?: string;
  initialCardCode?: string;
  initialWarehouseCode?: string;
  onOpenChange: (open: boolean) => void;
  onContinue: (choice: ScOrderSetupChoice) => void;
}) {
  const wasOpen = useRef(false);
  const [serviceCenterId, setServiceCenterId] = useState(initialServiceCenterId);
  const [cardCode, setCardCode] = useState(initialCardCode);
  const [warehouseCode, setWarehouseCode] = useState(initialWarehouseCode);

  // Each opening starts from the order's current setup, not the last unconfirmed edit.
  useEffect(() => {
    if (!open) {
      wasOpen.current = false;
      return;
    }
    if (wasOpen.current) return;
    wasOpen.current = true;
    setServiceCenterId(initialServiceCenterId);
    setCardCode(initialCardCode);
    setWarehouseCode(initialWarehouseCode);
  }, [initialCardCode, initialServiceCenterId, initialWarehouseCode, open]);

  const chosenCardCode = primaryCardCode(setup, cardCode);
  const chosenWarehouseCode = primaryWarehouseCode(setup, warehouseCode);
  const canContinue =
    setup !== null &&
    scOrderSetupBlock(setup) === null &&
    Boolean(serviceCenterId && chosenCardCode && chosenWarehouseCode);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Create service center order</DialogTitle>
          <DialogDescription>
            Choose the service center, the SAP customer the Sales Order bills, and the
            warehouse it ships from.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {setup ? (
            <ServiceCenterSetupFields
              centers={centers}
              setup={setup}
              serviceCenterId={serviceCenterId}
              cardCode={cardCode}
              warehouseCode={warehouseCode}
              onServiceCenterChange={setServiceCenterId}
              onCardCodeChange={setCardCode}
              onWarehouseCodeChange={setWarehouseCode}
            />
          ) : (
            <p className="text-sm text-muted-foreground">Loading service centers…</p>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!canContinue}
            onClick={() =>
              onContinue({
                serviceCenterId,
                cardCode: chosenCardCode,
                warehouseCode: chosenWarehouseCode,
              })
            }
          >
            Continue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
