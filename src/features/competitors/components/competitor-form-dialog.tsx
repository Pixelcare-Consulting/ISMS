"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  createCompetitorObservationAction,
  updateCompetitorObservationAction,
} from "@/features/competitors/actions/competitor.actions";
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

  const [competitorId, setCompetitorId] = useState(observation?.competitorId ?? "");
  const [branchId, setBranchId] = useState(() => {
    if (observation?.branchId && branches.some((branch) => branch.id === observation.branchId)) {
      return observation.branchId;
    }
    if (!observation && branches.length === 1) return branches[0]?.id ?? "";
    return "";
  });
  const [competitorBrandId, setCompetitorBrandId] = useState(
    observation?.competitorBrandId ?? "",
  );
  const [modelName, setModelName] = useState(storedModelName(observation));
  const [category, setCategory] = useState((observation?.category ?? "").toUpperCase());
  const [price, setPrice] = useState(
    observation?.price != null ? String(observation.price) : "",
  );
  const [promotion, setPromotion] = useState(observation?.promotion ?? "");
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

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!competitorId) {
      toast.error("Competitor is required");
      return;
    }
    if (!branchId) {
      toast.error(
        branches.length === 0
          ? "No branch is assigned in your area of responsibility"
          : "Branch is required",
      );
      return;
    }
    if (!observedAt) {
      toast.error("Observed date is required");
      return;
    }
    if (!competitorBrandId) {
      toast.error("Brand is required");
      return;
    }
    if (!modelName.trim()) {
      toast.error("Model is required");
      return;
    }
    if (!category.trim()) {
      toast.error("Category is required");
      return;
    }
    if (price.trim() === "" || !Number.isFinite(Number(price)) || Number(price) < 0) {
      toast.error(price.trim() === "" ? "Price is required" : "Price must be zero or greater");
      return;
    }

    const payload = {
      competitorId,
      branchId,
      competitorBrandId,
      modelName: modelName.trim(),
      category: category.trim(),
      price,
      promotion: promotion.trim() || null,
      notes: notes.trim() || null,
      observedAt: new Date(`${observedAt}T12:00:00`),
    };

    startTransition(async () => {
      const result = isEdit
        ? await updateCompetitorObservationAction({ id: observation!.id, ...payload })
        : await createCompetitorObservationAction(payload);

      if (result.error) {
        toast.error(String(result.error));
        return;
      }

      toast.success(isEdit ? "Observation updated" : "Observation created");
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit observation" : "Add observation"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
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

          <div className="space-y-2">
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

          <div className="grid gap-4 sm:grid-cols-2">
            <SearchableSelect
              label="Brand"
              id="competitorBrandId"
              options={brandOptions.map((b) => ({ id: b.id, label: b.label }))}
              value={competitorBrandId}
              onChange={setCompetitorBrandId}
              placeholder="Select brand"
              searchPlaceholder="Search brands…"
              disabled={pending}
            />
            <div className="space-y-2">
              <Label htmlFor="modelName">Model</Label>
              <Input
                id="modelName"
                value={modelName}
                onChange={(e) => setModelName(e.target.value.toUpperCase())}
                maxLength={255}
                placeholder="MODEL"
                autoCapitalize="characters"
                className="uppercase"
                disabled={pending}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="category">Category</Label>
              <Input
                id="category"
                value={category}
                onChange={(e) => setCategory(e.target.value.toUpperCase())}
                maxLength={120}
                placeholder="CATEGORY"
                autoCapitalize="characters"
                className="uppercase"
                disabled={pending}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="price">Price</Label>
              <Input
                id="price"
                type="number"
                min={0}
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0.00"
                disabled={pending}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="promotion">Promotion (optional)</Label>
            <Input
              id="promotion"
              value={promotion}
              onChange={(e) => setPromotion(e.target.value)}
              maxLength={255}
              placeholder="Promo name or offer"
              disabled={pending}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="notes">Notes (optional)</Label>
            <Textarea
              id="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={2000}
              rows={3}
            />
          </div>

          <DialogFooter>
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
