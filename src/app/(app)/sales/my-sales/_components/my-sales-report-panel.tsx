"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  exportMySalesReportPdfAction,
  listMySalesReportBranchesAction,
} from "@/features/reports/actions/my-sales-report.actions";

type BranchOption = { id: string; name: string };
type LoadState = "LOADING" | "READY" | "ERROR";

function downloadPdf(base64: string, filename: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function MySalesReportPanel() {
  const [pending, startTransition] = useTransition();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [branchId, setBranchId] = useState("");
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("LOADING");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listMySalesReportBranchesAction()
      .then((rows) => {
        if (cancelled) return;
        setBranches(rows);
        const only = rows.length === 1 ? rows[0] : undefined;
        if (only) setBranchId(only.id);
        setLoadState("READY");
      })
      .catch(() => {
        if (!cancelled) setLoadState("ERROR");
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  function retryBranches() {
    setLoadState("LOADING");
    setAttempt((current) => current + 1);
  }

  function download() {
    if (!from || !to || to < from) {
      setError("Pick a start date, and an end date on or after it.");
      return;
    }
    if (loadState !== "READY") return;
    if (branches.length === 0) {
      setError("No branches in your area.");
      return;
    }
    if (branches.length > 1 && !branchId) {
      setError("Choose a branch.");
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        const result = await exportMySalesReportPdfAction({
          from,
          to,
          branchId: branchId || undefined,
        });
        if ("error" in result && result.error) {
          toast.error(result.error);
          return;
        }
        if (!("success" in result) || !result.success || !result.base64) {
          toast.error("Export failed");
          return;
        }
        downloadPdf(result.base64, result.filename);
        toast.success("My sales PDF downloaded");
      } catch {
        toast.error("Export failed");
      }
    });
  }

  const ready = loadState === "READY";
  const onlyBranch = branches.length === 1 ? branches[0] : undefined;

  return (
    <div className="max-w-xl space-y-4 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
      <p className="text-sm text-muted-foreground">
        Sales for one branch in the chosen dates (Philippine time). The PDF lists each unit and a
        model total. Limited to your assigned branches.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="my-sales-from">From date</Label>
          <Input id="my-sales-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="my-sales-to">To date</Label>
          <Input id="my-sales-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </div>
      </div>

      {loadState === "LOADING" ? (
        <p className="text-sm text-muted-foreground">Loading branches…</p>
      ) : null}
      {onlyBranch ? (
        <p className="text-sm">
          <span className="font-medium">Branch. </span>
          {onlyBranch.name}
        </p>
      ) : null}
      {ready && branches.length > 1 ? (
        <SearchableSelect
          id="my-sales-branch"
          label="Branch"
          options={branches.map((branch) => ({ id: branch.id, label: branch.name }))}
          value={branchId}
          onChange={setBranchId}
          placeholder="Choose a branch"
          searchPlaceholder="Search branch…"
          emptyMessage="No branches in your area."
          allowClear
        />
      ) : null}
      {ready && branches.length === 0 ? (
        <p className="text-sm text-destructive" role="alert">
          No branches in your area.
        </p>
      ) : null}
      {loadState === "ERROR" ? (
        <p className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">
          Branches could not load.
          <Button type="button" variant="outline" size="sm" className="max-sm:h-11" onClick={retryBranches}>
            Try again
          </Button>
        </p>
      ) : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="button" className="max-sm:h-11" disabled={pending || !ready || branches.length === 0} onClick={download}>
        {pending ? "Preparing PDF…" : "Download PDF"}
      </Button>
    </div>
  );
}
