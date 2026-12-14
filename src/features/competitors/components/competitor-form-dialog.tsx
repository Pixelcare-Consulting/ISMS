"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  createCompetitorObservationsAction,
  updateCompetitorObservationAction,
} from "@/features/competitors/actions/competitor.actions";
import {
  MAX_OBSERVATIONS_PER_REQUEST,
  MAX_OBSERVATION_QUANTITY,
} from "@/features/competitors/schemas/competitor.schema";
import type { CompetitorObservationDto } from "@/features/competitors/services/competitor.service";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/utils/cn";
import { formatPeso } from "@/utils/format-currency";

export interface CompetitorFormOption {
  id: string;
  label: string;
}

interface CompetitorFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  observation?: CompetitorObservationDto | null;
  competitors: CompetitorFormOption[];
  branches: CompetitorFormOption[];
  brands: CompetitorFormOption[];
}

/** One brand line of the request. Every line is saved as its own observation. */
interface ObservationLine {
  key: number;
  competitorBrandId: string;
  modelName: string;
  category: string;
  quantity: string;
  price: string;
  promotion: string;
}

function toDateInputValue(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function storedModelName(observation?: CompetitorObservationDto | null) {
  return (observation?.competitorModel?.name ?? observation?.modelName ?? "").toUpperCase();
}

function emptyLine(key: number): ObservationLine {
  return {
    key,
    competitorBrandId: "",
    modelName: "",
    category: "",
    quantity: "",
    price: "",
    promotion: "",
  };
}

function lineFromObservation(observation: CompetitorObservationDto): ObservationLine {
  return {
    key: 0,
    competitorBrandId: observation.competitorBrandId ?? "",
    modelName: storedModelName(observation),
    category: (observation.category ?? "").toUpperCase(),
    quantity: observation.quantity != null ? String(observation.quantity) : "",
    price: observation.price != null ? String(observation.price) : "",
    promotion: observation.promotion ?? "",
  };
}

/** First problem on a line, or null when it can be saved. */
function lineError(line: ObservationLine): string | null {
  if (!line.competitorBrandId) return "Brand is required";
  if (!line.modelName.trim()) return "Model is required";
  if (!line.category.trim()) return "Category is required";
  const quantityText = line.quantity.trim();
  if (quantityText === "") return "Quantity is required";
  const quantity = Number(quantityText);
  if (!Number.isInteger(quantity)) return "Quantity must be a whole number";
  if (quantity < 1) return "Quantity must be at least 1";
  if (quantity > MAX_OBSERVATION_QUANTITY) {
    return `Quantity must be ${MAX_OBSERVATION_QUANTITY} or fewer`;
  }
  const priceText = line.price.trim();
  if (priceText === "") return "Price is required";
  if (!Number.isFinite(Number(priceText)) || Number(priceText) < 0) {
    return "Price must be zero or greater";
  }
  return null;
}

function linePayload(line: ObservationLine) {
  return {
    competitorBrandId: line.competitorBrandId,
    modelName: line.modelName.trim(),
    category: line.category.trim(),
    quantity: line.quantity.trim(),
    price: line.price.trim(),
    promotion: line.promotion.trim() || null,
  };
}

export function CompetitorFormDialog({
  open,
  onOpenChange,
  observation,
  competitors,
  branches,
  brands,
}: CompetitorFormDialogProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const isEdit = Boolean(observation);
  const nextLineKey = useRef(1);

  const [competitorId, setCompetitorId] = useState(observation?.competitorId ?? "");
  const [branchId, setBranchId] = useState(() => {
    if (observation?.branchId && branches.some((branch) => branch.id === observation.branchId)) {
      return observation.branchId;
    }
    if (!observation && branches.length === 1) return branches[0]?.id ?? "";
    return "";
  });
  const [lines, setLines] = useState<ObservationLine[]>(() =>
    observation ? [lineFromObservation(observation)] : [emptyLine(0)],
  );
  const [notes, setNotes] = useState(observation?.notes ?? "");
  const [observedAt] = useState(
    observation
      ? toDateInputValue(observation.observedAt)
      : toDateInputValue(new Date().toISOString()),
  );

  const competitorOptions = useMemo(() => {
    if (!observation?.competitorId) return competitors;
    if (competitors.some((c) => c.id === observation.competitorId)) return competitors;
    return [
      {
        id: observation.competitorId,
        label: `${observation.competitorName} (inactive)`,
      },
      ...competitors,
    ];
  }, [competitors, observation]);

  const brandOptions = useMemo(() => {
    if (!observation?.competitorBrandId) return brands;
    if (brands.some((b) => b.id === observation.competitorBrandId)) return brands;
    return [
      {
        id: observation.competitorBrandId,
        label: `${observation.brandName ?? "Unknown"} (inactive)`,
      },
      ...brands,
    ];
  }, [brands, observation]);

  /** Keys of brand lines shown as a one-line summary instead of their fields. */
  const [collapsedKeys, setCollapsedKeys] = useState<ReadonlySet<number>>(() => new Set());

  const canAddLine = !isEdit && lines.length < MAX_OBSERVATIONS_PER_REQUEST;
  const allCollapsed = lines.length > 0 && lines.every((line) => collapsedKeys.has(line.key));

  const brandLabels = useMemo(
    () => new Map(brandOptions.map((option) => [option.id, option.label])),
    [brandOptions],
  );

  function updateLine(key: number, patch: Partial<Omit<ObservationLine, "key">>) {
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  /** New brand opens; the ones already filled in fold away so the list stays short. */
  function addLine() {
    if (!canAddLine) return;
    const key = nextLineKey.current;
    nextLineKey.current += 1;
    setCollapsedKeys(new Set(lines.filter((line) => !lineError(line)).map((line) => line.key)));
    setLines((prev) => [...prev, emptyLine(key)]);
  }

  function removeLine(key: number) {
    setLines((prev) => (prev.length > 1 ? prev.filter((line) => line.key !== key) : prev));
    setCollapsedKeys((prev) => {
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }

  function toggleLine(key: number) {
    setCollapsedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleAllLines() {
    setCollapsedKeys(allCollapsed ? new Set() : new Set(lines.map((line) => line.key)));
  }

  function expandLine(key: number) {
    setCollapsedKeys((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }

  function validateHeader(): string | null {
    if (!competitorId) return "Competitor is required";
    if (!branchId) {
      return branches.length === 0
        ? "No branch is assigned in your area of responsibility"
        : "Branch is required";
    }
    if (!observedAt) return "Observed date is required";
    return null;
  }

  /** First line problem; opens that line so the person can see what to fix. */
  function validateLines(): string | null {
    for (const [index, line] of lines.entries()) {
      const error = lineError(line);
      if (error) {
        expandLine(line.key);
        return lines.length > 1 ? `Observation ${index + 1}: ${error}` : error;
      }
    }
    return null;
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const error = validateHeader() ?? validateLines();
    if (error) {
      toast.error(error);
      return;
    }

    const header = {
      competitorId,
      branchId,
      notes: notes.trim() || null,
      observedAt: new Date(`${observedAt}T12:00:00`),
    };

    startTransition(async () => {
      if (isEdit && observation) {
        const [line] = lines;
        if (!line) return;
        const result = await updateCompetitorObservationAction({
          id: observation.id,
          ...header,
          ...linePayload(line),
        });
        if (result.error) {
          toast.error(String(result.error));
          return;
        }
        toast.success("Observation updated");
      } else {
        const result = await createCompetitorObservationsAction({
          ...header,
          items: lines.map(linePayload),
        });
        if (result.error) {
          toast.error(String(result.error));
          return;
        }
        const count = result.observations?.length ?? lines.length;
        toast.success(count === 1 ? "Observation created" : `${count} observations created`);
      }
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Title and Cancel/Create stay in place; only the fields between them scroll. */}
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="shrink-0 border-b px-4 py-4 pr-12 sm:px-6">
          <DialogTitle>{isEdit ? "Edit observation" : "Add observations"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <SearchableSelect
                label="Competitor"
                id="competitorId"
                options={competitorOptions.map((c) => ({ id: c.id, label: c.label }))}
                value={competitorId}
                onChange={setCompetitorId}
                placeholder="Select competitor"
                searchPlaceholder="Search competitors…"
                disabled={pending}
              />

              <SearchableSelect
                label="Branch"
                id="observation-branch"
                options={branches.map((branch) => ({ id: branch.id, label: branch.label }))}
                value={branchId}
                onChange={setBranchId}
                placeholder={branches.length === 0 ? "No branch assigned" : "Select branch"}
                searchPlaceholder="Search branches…"
                emptyMessage="No branch is assigned in your area of responsibility."
                disabled={pending || branches.length === 0}
              />
            </div>

            <div className="space-y-2 sm:w-1/2 sm:pr-2">
              <Label htmlFor="observedAt">Observed date</Label>
              <Input
                id="observedAt"
                type="date"
                value={observedAt}
                readOnly
                disabled
                className="bg-muted"
              />
            </div>

            <div className="space-y-3">
              {!isEdit ? (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">
                    Observations{" "}
                    <span className="text-muted-foreground">({lines.length})</span>
                  </p>
                  <div className="flex items-center gap-2">
                    {lines.length > 1 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={toggleAllLines}
                        disabled={pending}
                      >
                        {allCollapsed ? (
                          <ChevronsUpDown className="size-4" />
                        ) : (
                          <ChevronsDownUp className="size-4" />
                        )}
                        {allCollapsed ? "Show all" : "Hide all"}
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={addLine}
                      disabled={pending || !canAddLine}
                    >
                      <Plus className="size-4" /> Add brand
                    </Button>
                  </div>
                </div>
              ) : null}

              {lines.map((line, index) => (
                <ObservationLineFields
                  key={line.key}
                  line={line}
                  index={index}
                  showHeading={!isEdit}
                  collapsed={!isEdit && collapsedKeys.has(line.key)}
                  brandLabel={brandLabels.get(line.competitorBrandId) ?? null}
                  canRemove={!isEdit && lines.length > 1}
                  brandOptions={brandOptions}
                  disabled={pending}
                  onChange={(patch) => updateLine(line.key, patch)}
                  onRemove={() => removeLine(line.key)}
                  onToggle={() => toggleLine(line.key)}
                />
              ))}
            </div>

            <div className="space-y-2">
              <Label htmlFor="notes">Notes (optional)</Label>
              <Textarea
                id="notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={2000}
                rows={3}
                disabled={pending}
              />
            </div>
          </div>

          <DialogFooter className="shrink-0 border-t px-4 py-4 sm:px-6">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : isEdit ? "Save changes" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface ObservationLineFieldsProps {
  line: ObservationLine;
  index: number;
  showHeading: boolean;
  /** Show only the heading and a one-line summary. */
  collapsed: boolean;
  brandLabel: string | null;
  canRemove: boolean;
  brandOptions: CompetitorFormOption[];
  disabled: boolean;
  onChange: (patch: Partial<Omit<ObservationLine, "key">>) => void;
  onRemove: () => void;
  onToggle: () => void;
}

/** "BRAND · MODEL · CATEGORY · Qty 3 · ₱1,200.00", leaving out what is still blank. */
function lineSummary(line: ObservationLine, brandLabel: string | null): string {
  const quantity = line.quantity.trim();
  const price = line.price.trim();
  const parts = [
    brandLabel,
    line.modelName.trim(),
    line.category.trim(),
    quantity ? `Qty ${quantity}` : "",
    price && Number.isFinite(Number(price)) ? formatPeso(Number(price)) : "",
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Not filled in yet";
}

function ObservationLineFields({
  line,
  index,
  showHeading,
  collapsed,
  brandLabel,
  canRemove,
  brandOptions,
  disabled,
  onChange,
  onRemove,
  onToggle,
}: ObservationLineFieldsProps) {
  const idPrefix = `observation-${line.key}`;
  const incomplete = lineError(line) != null;
  return (
    <div className={showHeading ? "space-y-4 rounded-lg border p-3" : "space-y-4"}>
      {showHeading ? (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onToggle}
            disabled={disabled}
            aria-expanded={!collapsed}
            aria-controls={`${idPrefix}-fields`}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform",
                collapsed && "-rotate-90",
              )}
            />
            <span className="shrink-0 text-sm font-medium">Observation {index + 1}</span>
            {collapsed ? (
              <span
                className={cn(
                  "truncate text-sm",
                  incomplete ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {lineSummary(line, brandLabel)}
              </span>
            ) : null}
          </button>
          {canRemove ? (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
              onClick={onRemove}
              disabled={disabled}
              aria-label={`Remove observation ${index + 1}`}
            >
              <Trash2 className="size-4" />
            </Button>
          ) : null}
        </div>
      ) : null}

      {collapsed ? null : (
        <div id={`${idPrefix}-fields`} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <SearchableSelect
              label="Brand"
              id={`${idPrefix}-brand`}
              options={brandOptions.map((b) => ({ id: b.id, label: b.label }))}
              value={line.competitorBrandId}
              onChange={(competitorBrandId) => onChange({ competitorBrandId })}
              placeholder="Select brand"
              searchPlaceholder="Search brands…"
              disabled={disabled}
            />
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-model`}>Model</Label>
              <Input
                id={`${idPrefix}-model`}
                value={line.modelName}
                onChange={(e) => onChange({ modelName: e.target.value.toUpperCase() })}
                maxLength={255}
                placeholder="MODEL"
                autoCapitalize="characters"
                className="uppercase"
                disabled={disabled}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-category`}>Category</Label>
              <Input
                id={`${idPrefix}-category`}
                value={line.category}
                onChange={(e) => onChange({ category: e.target.value.toUpperCase() })}
                maxLength={120}
                placeholder="CATEGORY"
                autoCapitalize="characters"
                className="uppercase"
                disabled={disabled}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-quantity`}>Quantity</Label>
              <Input
                id={`${idPrefix}-quantity`}
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_OBSERVATION_QUANTITY}
                step={1}
                value={line.quantity}
                onChange={(e) => onChange({ quantity: e.target.value })}
                placeholder="0"
                disabled={disabled}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-price`}>Price</Label>
              <Input
                id={`${idPrefix}-price`}
                type="number"
                min={0}
                step="0.01"
                value={line.price}
                onChange={(e) => onChange({ price: e.target.value })}
                placeholder="0.00"
                disabled={disabled}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-promotion`}>Promotion (optional)</Label>
            <Input
              id={`${idPrefix}-promotion`}
              value={line.promotion}
              onChange={(e) => onChange({ promotion: e.target.value })}
              maxLength={255}
              placeholder="Promo name or offer"
              disabled={disabled}
            />
          </div>
        </div>
      )}
    </div>
  );
}
