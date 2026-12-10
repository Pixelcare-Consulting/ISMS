import { Check, ScanLine, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type PcountScanSuccess = {
  kind: "counted" | "surplus";
  serialNo: string;
  countedStatusCode: string | null;
};

interface PcountScanPanelProps {
  value: string;
  pending: boolean;
  scanning: boolean;
  canScan: boolean;
  lastScan: PcountScanSuccess | null;
  onChange: (value: string) => void;
  onScan: () => void;
  onDismissSuccess: () => void;
}

export function PcountScanPanel({
  value,
  pending,
  scanning,
  canScan,
  lastScan,
  onChange,
  onScan,
  onDismissSuccess,
}: PcountScanPanelProps) {
  const disabled = pending || !canScan;
  const statusCode = lastScan?.countedStatusCode?.trim() || null;

  return (
    <div className="w-full min-w-0 space-y-3">
      <section className="w-full min-w-0 rounded-2xl bg-[hsl(248_32%_18%)] p-5 text-white shadow-sm">
        <div className="flex items-start gap-3">
          <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/10">
            <ScanLine className="size-4" aria-hidden />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold">Scan Serial Number</h2>
            <p className="text-sm text-white/70">
              {canScan
                ? "Use barcode scanner or type the serial number"
                : "Scanning is available while this session is counting."}
            </p>
          </div>
        </div>
        <form
          className="mt-4 flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            if (!disabled) onScan();
          }}
        >
          <Input
            id="stock-count-scan"
            aria-label="Serial number"
            placeholder="Enter serial number..."
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            autoComplete="off"
            className="h-11 min-w-0 border-0 bg-white text-slate-900 placeholder:text-slate-400 focus-visible:ring-emerald-600"
          />
          <Button
            type="submit"
            disabled={disabled}
            className="h-11 min-h-10 w-full bg-emerald-600 px-5 text-white hover:bg-emerald-700 focus-visible:ring-emerald-600 sm:w-auto"
          >
            <ScanLine aria-hidden />
            {scanning ? "Scanning…" : "Scan"}
          </Button>
        </form>
      </section>

      {lastScan ? (
        <div className="relative rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-950">
          <button
            type="button"
            className="absolute right-3 top-3 rounded-md p-1 text-emerald-700 hover:bg-emerald-100"
            aria-label="Dismiss scan result"
            onClick={onDismissSuccess}
          >
            <X className="size-4" aria-hidden />
          </button>
          <div className="flex items-start gap-3 pr-6">
            <div className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-500 text-white">
              <Check className="size-4" aria-hidden />
            </div>
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-semibold">Serial scanned successfully</p>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-mono text-sm">{lastScan.serialNo}</p>
                {statusCode ? (
                  <Badge
                    variant="outline"
                    className="border-emerald-200 bg-emerald-100 text-emerald-800"
                  >
                    {statusCode}
                  </Badge>
                ) : null}
                {lastScan.kind === "surplus" ? (
                  <Badge variant="outline" className="border-emerald-300 bg-white text-emerald-800">
                    Surplus
                  </Badge>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
