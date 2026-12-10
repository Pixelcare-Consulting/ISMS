import { stockCountProgress } from "@/features/stock-audit/lib/stock-count-progress";
import type { StockCountSessionDetailDto } from "@/features/stock-audit/services/stock-count-session-detail";
import { Card, CardContent } from "@/components/ui/card";

interface PcountProgressCardProps {
  lines: StockCountSessionDetailDto["lines"];
}

function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

function ProgressRing({ percent }: { percent: number }) {
  const size = 96;
  const stroke = 9;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, percent));
  const dash = (clamped / 100) * circumference;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="shrink-0"
      aria-hidden
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        className="text-slate-200"
        stroke="currentColor"
        strokeWidth={stroke}
      />
      {clamped > 0 ? (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          className="text-emerald-500"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference - dash}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      ) : null}
    </svg>
  );
}

export function PcountProgressCard({ lines }: PcountProgressCardProps) {
  const progress = stockCountProgress(lines);

  return (
    <Card className="w-full min-w-0 rounded-2xl border-slate-200/80 bg-white shadow-sm">
      <CardContent className="flex h-full flex-col justify-center gap-4 p-5 sm:p-6">
        <p className="text-sm font-semibold text-slate-800">Counting Progress</p>
        <div className="flex items-center gap-4">
          <div className="relative grid size-24 shrink-0 place-items-center">
            <ProgressRing percent={progress.percent} />
            <span className="absolute text-xl font-semibold tabular-nums text-slate-900">
              {progress.percent}%
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-lg font-semibold tabular-nums text-slate-900">
              {formatCount(progress.countedCount)} / {formatCount(progress.expectedCount)}
            </p>
            <p className="text-sm text-slate-500">Scanned</p>
            <p className="mt-1 text-sm tabular-nums text-slate-400">
              {formatCount(progress.pendingCount)} pending
            </p>
            {progress.surplusCount > 0 ? (
              <p className="text-sm tabular-nums text-slate-400">
                {formatCount(progress.surplusCount)} surplus
              </p>
            ) : null}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
