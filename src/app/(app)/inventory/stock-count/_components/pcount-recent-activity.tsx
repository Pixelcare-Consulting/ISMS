"use client";

import { useState } from "react";

import type { StockCountActivityEvent } from "@/features/stock-audit/lib/stock-count-activity";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/utils/cn";

import { formatManilaDateTime } from "./pcount-display";

interface PcountRecentActivityProps {
  events: StockCountActivityEvent[];
}

const PREVIEW_COUNT = 5;

function dotClass(kind: StockCountActivityEvent["kind"]): string {
  switch (kind) {
    case "serial_counted":
      return "bg-emerald-500";
    case "session_started":
      return "bg-blue-500";
    case "variance_recorded":
    case "investigation":
    case "adjustment_posted":
    case "session_closed":
      return "bg-slate-300";
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}

export function PcountRecentActivity({ events }: PcountRecentActivityProps) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? events : events.slice(0, PREVIEW_COUNT);
  const canExpand = events.length > PREVIEW_COUNT;

  return (
    <Card className="rounded-2xl border-slate-200/80 bg-white shadow-sm">
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-base">Recent Activity</CardTitle>
        {canExpand ? (
          <Button
            type="button"
            variant="link"
            className="h-auto px-0 text-sm"
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? "Show less" : "View all"}
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">No activity yet.</p>
        ) : (
          <ol className="space-y-4">
            {visible.map((event) => {
              const when = formatManilaDateTime(event.at);
              return (
                <li key={event.id} className="flex gap-3">
                  <span
                    className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", dotClass(event.kind))}
                    aria-hidden
                  />
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">
                      {when ?? "—"}
                      {event.actorName ? ` · ${event.actorName}` : ""}
                    </p>
                    <p className="text-sm text-slate-800">{event.message}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
