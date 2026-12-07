"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { SaleSerialField } from "@/app/(app)/sales/_components/sale-serial-field";
import { useSalesEditSource } from "@/app/(app)/sales/_components/sales-source";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  listModelsForSalesAction,
  listPackageTypesForSalesAction,
  resolveModelPriceForSalesAction,
  type AgingSellableSerial,
} from "@/features/sales/actions/sales.actions";
import {
  isToFollowSerial,
  RESERVED_SALE_NEEDS_REAL_SERIAL,
  TO_FOLLOW_SERIAL_ID,
  TO_FOLLOW_SERIAL_LABEL,
} from "@/features/sales/constants/to-follow-serial";

export type DraftSaleDetail = {
  key: string;
  /** Ties all sets from one Add/Edit Line Items session for package-level edit/delete. */
  packageGroupKey: string;
  packageTypeId: string;
  packageTypeName: string;
  brandId: string;
  brandName: string;
  promoTypeId: string | null;
  promoTypeName: string | null;
  modelId: string;
  modelLabel: string;
  // Holds a real serial id, or TO-FOLLOW when the unit serial is still pending.
  serialNumberId: string;
  serialNo: string;
  saleAmount: number;
  modelPrice: number | null;
  deliveryNo: string | null;
  deliveryDate: string | null;
};

type PackageOption = {
  id: string;
  name: string;
  quantity: number;
};

type LookupOption = {
  id: string;
  name: string;
};

type ModelOption = {
  id: string;
  skuCode: string;
  name: string;
  srp: string | null;
  brandId: string | null;
};

type DetailSetDraft = {
  brandId: string;
  modelId: string;
  serialNumberId: string;
  serialNo: string;
  serialSkuCode: string;
  saleAmount: string;
  modelPrice: string;
  /** True when the model has no master price list at all. */
  noPriceList: boolean;
  /** When set, price came from an older (non-current) price list period. */
  priceFallbackDate: string | null;
  /**
   * Delivery is captured once for the whole package and inherited by every set.
   * A set only carries its own values when it ships separately (typically a
   * TO-FOLLOW unit that goes out on a later delivery receipt).
   */
  deliveryOverride: boolean;
  deliveryNo: string;
  deliveryDate: string;
};

function emptySet(): DetailSetDraft {
  return {
    brandId: "",
    modelId: "",
    serialNumberId: "",
    serialNo: "",
    serialSkuCode: "",
    saleAmount: "",
    modelPrice: "",
    noPriceList: false,
    priceFallbackDate: null,
    deliveryOverride: false,
    deliveryNo: "",
    deliveryDate: "",
  };
}

function formatPriceListDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  if (!year || !month || !day) return isoDate;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function newClientKey(): string {
  return `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Package-level delivery is whatever the first set carries; the rest are overrides. */
function packageDelivery(rows: DraftSaleDetail[] | undefined) {
  const first = rows?.[0];
  return {
    deliveryNo: first?.deliveryNo ?? "",
    deliveryDate: first?.deliveryDate ?? "",
  };
}

function draftToSet(
  row: DraftSaleDetail,
  base: { deliveryNo: string; deliveryDate: string },
): DetailSetDraft {
  const deliveryNo = row.deliveryNo ?? "";
  const deliveryDate = row.deliveryDate ?? "";
  return {
    brandId: row.brandId,
    modelId: row.modelId,
    serialNumberId: row.serialNumberId,
    serialNo: row.serialNo,
    serialSkuCode: "",
    saleAmount: String(row.saleAmount),
    modelPrice: row.modelPrice == null ? "" : String(row.modelPrice),
    noPriceList: false,
    priceFallbackDate: null,
    deliveryOverride:
      deliveryNo !== base.deliveryNo || deliveryDate !== base.deliveryDate,
    deliveryNo,
    deliveryDate,
  };
}

function rowsToSets(rows: DraftSaleDetail[]): DetailSetDraft[] {
  const base = packageDelivery(rows);
  return rows.map((row) => draftToSet(row, base));
}

export function AddTransactionDetailDialog({
  stockBranchId,
  stockSourceName,
  brands,
  promoTypes,
  usedSerialIds,
  transactionDate,
  initialRows,
  showDelivery,
  /** When false, the serial picker does not offer TO-FOLLOW. */
  allowToFollow = true,
  onAdd,
  onClose,
}: {
  stockBranchId: string;
  stockSourceName: string;
  brands: LookupOption[];
  promoTypes: LookupOption[];
  usedSerialIds: Set<string>;
  /** YYYY-MM-DD — used to resolve model price against the right price list period. */
  transactionDate?: string;
  /** When set, dialog opens in edit mode with these package sets prefilled. */
  initialRows?: DraftSaleDetail[];
  /** False for pickup sales, which never produce a delivery receipt. */
  showDelivery: boolean;
  allowToFollow?: boolean;
  onAdd: (rows: DraftSaleDetail[]) => void;
  onClose: () => void;
}) {
  const { countAgingSellableStock } = useSalesEditSource().actions;
  const isEdit = Boolean(initialRows && initialRows.length > 0);
  const editGroupKey = initialRows?.[0]?.packageGroupKey;
  const initialRowsRef = useRef(initialRows);
  const [pending, startTransition] = useTransition();
  const [packages, setPackages] = useState<PackageOption[]>([]);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [packageTypeId, setPackageTypeId] = useState(
    () => initialRows?.[0]?.packageTypeId ?? "",
  );
  /** Shared across every set in the package — promo applies to all serials. */
  const [promoTypeId, setPromoTypeId] = useState(
    () => initialRows?.[0]?.promoTypeId ?? "",
  );
  const [deliveryNo, setDeliveryNo] = useState(
    () => packageDelivery(initialRows).deliveryNo,
  );
  const [deliveryDate, setDeliveryDate] = useState(
    () => packageDelivery(initialRows).deliveryDate,
  );
  const [sets, setSets] = useState<DetailSetDraft[]>(() =>
    initialRows?.length ? rowsToSets(initialRows) : [emptySet()],
  );
  const [hydrated, setHydrated] = useState(!isEdit);
  const [agingCount, setAgingCount] = useState<number | null>(null);
  const [agedSerialsBySet, setAgedSerialsBySet] = useState<
    AgingSellableSerial[][]
  >([]);
  const agingCheckRef = useRef(0);
  const agingEpoch = useRef(0);
  const agingRequestBySet = useRef<number[]>([]);
  const setsRef = useRef(sets);

  const selectedPackage = useMemo(
    () => packages.find((p) => p.id === packageTypeId) ?? null,
    [packages, packageTypeId],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      try {
        const [pkgRows, modelRows] = await Promise.all([
          listPackageTypesForSalesAction(),
          listModelsForSalesAction(),
        ]);
        if (cancelled) return;
        setPackages(pkgRows);
        setModels(modelRows);

        // Re-apply edit values after options load so selects resolve correctly.
        const rows = initialRowsRef.current;
        if (rows?.length) {
          const first = rows[0]!;
          const base = packageDelivery(rows);
          setPackageTypeId(first.packageTypeId);
          setPromoTypeId(first.promoTypeId ?? "");
          setDeliveryNo(base.deliveryNo);
          setDeliveryDate(base.deliveryDate);
          setSets(rowsToSets(rows));
          setHydrated(true);
        }
      } catch {
        if (cancelled) return;
        toast.error("Failed to load detail options");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [stockBranchId]);

  const stockBranchRef = useRef(stockBranchId);
  useEffect(() => {
    if (stockBranchRef.current === stockBranchId) return;
    stockBranchRef.current = stockBranchId;
    agingCheckRef.current += 1;
    agingEpoch.current += 1;
    setAgingCount(null);
    setAgedSerialsBySet([]);
    setSets((prev) =>
      prev.map((set) => ({
        ...set,
        serialNumberId: "",
        serialNo: "",
        serialSkuCode: "",
      })),
    );
  }, [stockBranchId]);

  useEffect(() => {
    setsRef.current = sets;
  }, [sets]);

  const writeAgedSerials = useCallback(
    (index: number, serials: AgingSellableSerial[]) => {
      setAgedSerialsBySet((prev) => {
        const next = prev.slice();
        next[index] = serials;
        return next;
      });
    },
    [],
  );

  const fetchSetAging = useCallback(
    async (index: number, modelId: string, alertRequestId: number | null) => {
      const requestId = (agingRequestBySet.current[index] ?? 0) + 1;
      agingRequestBySet.current[index] = requestId;
      const epoch = agingEpoch.current;
      writeAgedSerials(index, []);
      if (!countAgingSellableStock || !modelId || !stockBranchId) return;

      const stillCurrent = () =>
        agingEpoch.current === epoch &&
        agingRequestBySet.current[index] === requestId;

      try {
        const result = await countAgingSellableStock({
          stockSourceId: stockBranchId,
          modelId,
        });
        if (!stillCurrent()) return;
        writeAgedSerials(index, result.serials);
        if (
          alertRequestId != null &&
          alertRequestId === agingCheckRef.current
        ) {
          setAgingCount(result.count > 0 ? result.count : null);
        }
      } catch {
        if (!stillCurrent()) return;
        writeAgedSerials(index, []);
        if (
          alertRequestId != null &&
          alertRequestId === agingCheckRef.current
        ) {
          setAgingCount(null);
        }
        toast.error("Failed to check model aging");
      }
    },
    [countAgingSellableStock, stockBranchId, writeAgedSerials],
  );

  useEffect(() => {
    if (!hydrated) return;
    setsRef.current.forEach((set, index) => {
      if (!set.modelId) return;
      void fetchSetAging(index, set.modelId, null);
    });
  }, [hydrated, stockBranchId, fetchSetAging]);

  useEffect(() => {
    return () => {
      agingEpoch.current += 1;
    };
  }, []);

  function dismissAgingCheck() {
    agingCheckRef.current += 1;
    setAgingCount(null);
  }

  function onPackageChange(id: string) {
    dismissAgingCheck();
    agingEpoch.current += 1;
    setAgedSerialsBySet([]);
    setPackageTypeId(id);
    const pkg = packages.find((p) => p.id === id);
    const n = Math.max(1, pkg?.quantity ?? 1);
    setSets(Array.from({ length: n }, () => emptySet()));
  }

  function updateSet(index: number, patch: Partial<DetailSetDraft>) {
    setSets((prev) =>
      prev.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    );
  }

  function onSetBrandChange(index: number, brandId: string) {
    dismissAgingCheck();
    void fetchSetAging(index, "", null);
    updateSet(index, {
      brandId,
      modelId: "",
      serialNumberId: "",
      serialNo: "",
      serialSkuCode: "",
      modelPrice: "",
      noPriceList: false,
      priceFallbackDate: null,
    });
  }

  async function onModelChange(index: number, modelId: string) {
    updateSet(index, {
      modelId,
      serialNumberId: "",
      serialNo: "",
      serialSkuCode: "",
    });
    const alertRequestId = ++agingCheckRef.current;
    setAgingCount(null);
    const agingTask = fetchSetAging(index, modelId, alertRequestId);
    if (!modelId) {
      updateSet(index, {
        modelPrice: "",
        noPriceList: false,
        priceFallbackDate: null,
      });
      await agingTask;
      return;
    }

    const priceTask = (async () => {
      try {
        const resolved = await resolveModelPriceForSalesAction({
          modelId,
          packageTypeId: packageTypeId || undefined,
          transactionDate: transactionDate || undefined,
        });
        if (resolved) {
          updateSet(index, {
            modelPrice: String(resolved.amount),
            noPriceList: false,
            priceFallbackDate:
              resolved.source === "pricelist_fallback"
                ? resolved.periodStart
                : null,
          });
        } else {
          updateSet(index, {
            modelPrice: "0",
            noPriceList: true,
            priceFallbackDate: null,
          });
        }
      } catch {
        toast.error("Failed to resolve model price");
        updateSet(index, {
          modelPrice: "0",
          noPriceList: true,
          priceFallbackDate: null,
        });
      }
    })();

    await Promise.all([priceTask, agingTask]);
  }

  function modelOptionsForSet(set: DetailSetDraft) {
    return models.filter((m) => !set.brandId || m.brandId === set.brandId);
  }

  function excludedSerialIdsFor(index: number): Set<string> {
    const ids = new Set(usedSerialIds);
    sets.forEach((set, setIndex) => {
      if (setIndex === index) return;
      if (set.serialNumberId && !isToFollowSerial(set.serialNumberId)) {
        ids.add(set.serialNumberId);
      }
    });
    return ids;
  }

  function submit() {
    if (!selectedPackage) {
      toast.error("Select a package type");
      return;
    }

    const packageGroupKey = editGroupKey ?? newClientKey();
    const rows: DraftSaleDetail[] = [];
    for (let i = 0; i < sets.length; i++) {
      const set = sets[i]!;
      if (!set.brandId) {
        toast.error(`Set ${i + 1}: brand is required`);
        return;
      }
      if (!set.modelId) {
        toast.error(`Set ${i + 1}: model is required`);
        return;
      }
      if (!set.serialNumberId) {
        toast.error(`Set ${i + 1}: serial number is required`);
        return;
      }
      if (!allowToFollow && isToFollowSerial(set.serialNumberId)) {
        toast.error(RESERVED_SALE_NEEDS_REAL_SERIAL);
        return;
      }
      const saleAmountRaw = set.saleAmount.trim();
      // Must be typed in (Number("") would silently save 0). 0 stays valid for free items.
      if (saleAmountRaw === "") {
        toast.error(`Set ${i + 1}: sale amount is required`);
        return;
      }
      const saleAmount = Number(saleAmountRaw);
      if (!Number.isFinite(saleAmount) || saleAmount < 0) {
        toast.error(`Set ${i + 1}: sale amount must be 0 or more`);
        return;
      }
      const modelPriceRaw = set.modelPrice.trim();
      const modelPrice = modelPriceRaw === "" ? 0 : Number(modelPriceRaw);
      if (!Number.isFinite(modelPrice) || modelPrice < 0) {
        toast.error(`Set ${i + 1}: model price is invalid`);
        return;
      }
      const model = models.find((m) => m.id === set.modelId);
      const isToFollow = isToFollowSerial(set.serialNumberId);
      if (!isToFollow && !set.serialNo) {
        toast.error(`Set ${i + 1}: serial not found`);
        return;
      }
      const brand = brands.find((b) => b.id === set.brandId);
      if (!brand) {
        toast.error(`Set ${i + 1}: brand not found`);
        return;
      }
      const promo = promoTypeId
        ? (promoTypes.find((p) => p.id === promoTypeId) ?? null)
        : null;
      rows.push({
        key: newClientKey(),
        packageGroupKey,
        packageTypeId: selectedPackage.id,
        packageTypeName: selectedPackage.name,
        brandId: brand.id,
        brandName: brand.name,
        promoTypeId: promo?.id ?? null,
        promoTypeName: promo?.name ?? null,
        modelId: set.modelId,
        modelLabel: model ? `${model.skuCode} · ${model.name}` : set.modelId,
        serialNumberId: isToFollow ? TO_FOLLOW_SERIAL_ID : set.serialNumberId,
        serialNo: isToFollow ? TO_FOLLOW_SERIAL_LABEL : set.serialNo,
        saleAmount,
        modelPrice,
        deliveryNo: showDelivery
          ? (set.deliveryOverride ? set.deliveryNo : deliveryNo).trim() || null
          : null,
        deliveryDate: showDelivery
          ? (set.deliveryOverride ? set.deliveryDate : deliveryDate) || null
          : null,
      });
    }

    // Allow multiple TO-FOLLOW lines; only block duplicate real serials.
    const realSerialIds = rows
      .map((r) => r.serialNumberId)
      .filter((id) => !isToFollowSerial(id));
    if (new Set(realSerialIds).size !== realSerialIds.length) {
      toast.error("Duplicate serials in this package are not allowed");
      return;
    }

    startTransition(() => {
      onAdd(rows);
      toast.success(
        isEdit
          ? rows.length === 1
            ? "Updated 1 detail line"
            : `Updated ${rows.length} detail lines`
          : rows.length === 1
            ? "Added 1 detail line"
            : `Added ${rows.length} detail lines`,
      );
    });
  }

  return (
    <>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex w-full max-w-2xl max-h-[calc(100svh-2rem)] min-h-0 flex-col overflow-hidden rounded-xl border bg-card shadow-xl">
        <div className="shrink-0 rounded-t-xl border-b bg-card p-4 sm:p-6">
          <h3 className="text-lg font-semibold">
            {isEdit ? "Edit Line Items" : "Add Line Items"}
          </h3>
          <p className="text-sm text-muted-foreground">
            Choose a package. Quantity expands into one set per unit; each set
            needs its own brand, model, and STK serial from the stock source
            branch.
          </p>
          {stockSourceName ? (
            <p className="mt-1 text-sm text-foreground">
              Stock source: {stockSourceName}
            </p>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          <div className="space-y-2">
            <Label>Package *</Label>
            <SearchableSelect
              options={packages.map((p) => ({
                id: p.id,
                label: `${p.name} — qty ${p.quantity}`,
              }))}
              value={packageTypeId}
              onChange={onPackageChange}
              placeholder={loading ? "Loading packages…" : "Select package…"}
              searchPlaceholder="Search packages…"
              emptyMessage="No active package types."
              disabled={loading || packages.length === 0 || !hydrated}
            />
          </div>

          {selectedPackage ? (
            <p className="text-sm text-muted-foreground">
              This package creates {selectedPackage.quantity} set
              {selectedPackage.quantity === 1 ? "" : "s"}.
            </p>
          ) : null}

          <div className="space-y-2">
            <SearchableSelect
              label="Promo type"
              options={promoTypes.map((p) => ({
                id: p.id,
                label: p.name,
              }))}
              value={promoTypeId}
              onChange={setPromoTypeId}
              placeholder="Optional promo…"
              searchPlaceholder="Search promo types…"
              emptyMessage="No promo types."
              disabled={loading || !hydrated}
            />
            <p className="text-xs text-muted-foreground">
              Applies to every serial in this package.
            </p>
          </div>

          {showDelivery ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="delivery-no">Delivery number</Label>
                <Input
                  id="delivery-no"
                  value={deliveryNo}
                  onChange={(e) => setDeliveryNo(e.target.value)}
                  placeholder="Delivery number"
                  autoComplete="off"
                  disabled={!hydrated}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="delivery-date">Delivery date</Label>
                <Input
                  id="delivery-date"
                  type="date"
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  disabled={!hydrated}
                />
              </div>
              <p className="text-xs text-muted-foreground sm:col-span-2">
                Applies to every set below. Leave blank when the delivery
                receipt is not issued yet — it can be filled in later per line.
              </p>
            </div>
          ) : null}

          {packageTypeId ? (
          <div className="space-y-3">
            {sets.map((set, index) => {
              const modelOpts = modelOptionsForSet(set);
              return (
                <div
                  key={index}
                  className="space-y-3 rounded-xl border border-border/80 bg-muted/40 p-3 sm:p-4"
                >
                  <p className="text-sm font-medium">Set {index + 1}</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <SearchableSelect
                      label="Brand *"
                      options={brands.map((b) => ({ id: b.id, label: b.name }))}
                      value={set.brandId}
                      onChange={(id) => onSetBrandChange(index, id)}
                      placeholder="Select brand…"
                      searchPlaceholder="Search brands…"
                      emptyMessage="No brands."
                      disabled={loading || brands.length === 0 || !hydrated}
                    />
                    <SearchableSelect
                      label="Model *"
                      options={modelOpts.map((m) => ({
                        id: m.id,
                        label: `${m.skuCode} · ${m.name}`,
                      }))}
                      value={set.modelId}
                      onChange={(id) => void onModelChange(index, id)}
                      placeholder={
                        !set.brandId ? "Select brand first…" : "Select model…"
                      }
                      searchPlaceholder="Search models…"
                      emptyMessage="No models for this brand."
                      disabled={loading || !set.brandId || !hydrated}
                    />
                    <SaleSerialField
                      key={`${stockBranchId}:${set.modelId}:${index}`}
                      id={`sale-serial-${index}`}
                      stockBranchId={stockBranchId}
                      modelId={set.modelId}
                      value={set.serialNumberId}
                      agedSerials={agedSerialsBySet[index] ?? []}
                      excludeSerialIds={excludedSerialIdsFor(index)}
                      selectedSerial={
                        set.serialNumberId &&
                        !isToFollowSerial(set.serialNumberId) &&
                        set.serialNo
                          ? {
                              id: set.serialNumberId,
                              serialNo: set.serialNo,
                              skuCode: set.serialSkuCode,
                            }
                          : null
                      }
                      disabled={!hydrated}
                      allowToFollow={allowToFollow}
                      onChange={(serial) =>
                        updateSet(index, {
                          serialNumberId: serial.id,
                          serialNo: serial.serialNo,
                          serialSkuCode: serial.skuCode,
                        })
                      }
                    />
                    <div className="space-y-2">
                      <Label htmlFor={`sale-amount-${index}`}>
                        Sale amount *
                      </Label>
                      <Input
                        id={`sale-amount-${index}`}
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        aria-required="true"
                        value={set.saleAmount}
                        onChange={(e) =>
                          updateSet(index, { saleAmount: e.target.value })
                        }
                        placeholder="0.00"
                        disabled={!hydrated}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`model-price-${index}`}>
                        Model price
                      </Label>
                      <Input
                        id={`model-price-${index}`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={set.modelPrice}
                        readOnly
                        disabled
                        placeholder="0.00"
                      />
                      {set.noPriceList ? (
                        <p className="text-xs text-muted-foreground">
                          No price list set up for this model. Price stays at 0
                          and cannot be edited.
                        </p>
                      ) : set.priceFallbackDate ? (
                        <p className="text-xs text-muted-foreground">
                          Using latest price list from{" "}
                          {formatPriceListDate(set.priceFallbackDate)}.
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {showDelivery ? (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id={`delivery-override-${index}`}
                          checked={set.deliveryOverride}
                          onCheckedChange={(checked) => {
                            const on = checked === true;
                            updateSet(index, {
                              deliveryOverride: on,
                              // Seed from the package default so the override
                              // starts where the user left off, not empty.
                              deliveryNo: on ? deliveryNo : "",
                              deliveryDate: on ? deliveryDate : "",
                            });
                          }}
                        />
                        <Label
                          htmlFor={`delivery-override-${index}`}
                          className="text-sm font-normal"
                        >
                          This set ships on a different delivery
                        </Label>
                      </div>

                      {set.deliveryOverride ? (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-2">
                            <Label htmlFor={`delivery-no-${index}`}>
                              Delivery number
                            </Label>
                            <Input
                              id={`delivery-no-${index}`}
                              value={set.deliveryNo}
                              onChange={(e) =>
                                updateSet(index, { deliveryNo: e.target.value })
                              }
                              placeholder="Delivery number"
                              autoComplete="off"
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor={`delivery-date-${index}`}>
                              Delivery date
                            </Label>
                            <Input
                              id={`delivery-date-${index}`}
                              type="date"
                              value={set.deliveryDate}
                              onChange={(e) =>
                                updateSet(index, {
                                  deliveryDate: e.target.value,
                                })
                              }
                            />
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap justify-end gap-2 rounded-b-xl border-t bg-card p-4 sm:p-6">
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={pending || loading || !hydrated}
            onClick={submit}
          >
            {isEdit ? "Save Changes" : "Add Details"}
          </Button>
        </div>
      </div>
    </div>
    <AlertDialog
      open={agingCount !== null}
      onOpenChange={(open) => {
        if (!open) setAgingCount(null);
      }}
    >
      <AlertDialogContent className="z-[80]" overlayClassName="z-[80]">
        <AlertDialogHeader>
          <AlertDialogTitle>MODEL AGING VALIDATION</AlertDialogTitle>
          <AlertDialogDescription>
            ({agingCount ?? 0}) serial(s) on this model are over 30 days from dr date.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction onClick={() => setAgingCount(null)}>
            OK
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}
