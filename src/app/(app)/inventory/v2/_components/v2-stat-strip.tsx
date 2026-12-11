import Link from "next/link";
import type { ReactNode } from "react";

import { SidebarNavCountBadge } from "@/app/(app)/_components/sidebar-nav-count-badge";
import { isBranchInventoryV2HiddenStatus } from "@/features/inventory/utils/branch-inventory-v2";
import type { BranchInventoryV2StatusAmounts } from "@/features/inventory/utils/branch-inventory-v2-card-amounts";
import { StatusCodeBadge } from "@/features/reason-status/components/status-code-badge";
import { cn } from "@/utils/cn";
import { formatPeso } from "@/utils/format-currency";

interface V2StatStripProps {
  statuses: readonly { code: string; name: string; count: number; color?: string | null }[];
  totalUnits?: number;
  offPlanogramCount?: number;
  /** Server-computed peso value for this branch. Zero stays ₱0, same as the home cards. */
  statusAmounts: BranchInventoryV2StatusAmounts;
  /** Unread units per status code for this branch. Hidden when a status has none. */
  unreadByCode?: Record<string, number>;
  className?: string;
  /** Show at most this many status cards (branch mockup uses ~6). */
  maxStatusCards?: number;
  /** Service centers have no planogram, so their strip leaves this card out. */
  showOffPlanogram?: boolean;
  /**
   * Turns the total and status cards into the status filter. Every status gets a card,
   * because the cards are then the only way to pick one.
   */
  filter?: {
    selectedCode?: string;
    /** Null clears the status. */
    hrefFor: (code: string | null) => string;
  };
}

const CARD_CLASS = "min-w-0 rounded-xl border border-border/80 bg-card p-3 shadow-sm sm:p-4";
const VALUE_CLASS = "mt-2 text-2xl font-semibold tabular-nums";

function StatCard({
  href,
  active,
  children,
}: {
  href?: string;
  active: boolean;
  children: ReactNode;
}) {
  if (!href) return <div className={CARD_CLASS}>{children}</div>;
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "true" : undefined}
      className={cn(
        CARD_CLASS,
        "block outline-none transition-colors hover:border-teal-500 focus-visible:ring-2 focus-visible:ring-ring",
        active && "border-teal-600 bg-teal-50 ring-1 ring-teal-600 dark:bg-teal-950/40",
      )}
    >
      {children}
    </Link>
  );
}

function StatAmount({ amount, className }: { amount: number; className?: string }) {
  const value = Number.isFinite(amount) ? amount : 0;
  return (
    <p className={cn("mt-1 break-words text-sm font-medium tabular-nums", className)}>{formatPeso(value)}</p>
  );
}

export function V2StatStrip({
  statuses,
  totalUnits,
  offPlanogramCount = 0,
  statusAmounts,
  unreadByCode = {},
  className,
  maxStatusCards = 6,
  showOffPlanogram = true,
  filter,
}: V2StatStripProps) {
  const shown = statuses.filter((status) => !isBranchInventoryV2HiddenStatus(status.code));
  const visible = filter
    ? shown.filter((status) => status.count > 0 || status.code === filter.selectedCode)
    : shown.slice(0, maxStatusCards);
  const showTotal = totalUnits != null;
  if (!showTotal && visible.length === 0 && offPlanogramCount === 0) return null;

  return (
    // Columns follow the available width, so a card never gets narrower than its content.
    <div className={cn("responsive-card-grid", className)}>
      {showTotal ? (
        <StatCard href={filter?.hrefFor(null)} active={!filter?.selectedCode}>
          <p className="text-xs font-medium text-muted-foreground">Total units</p>
          <p className={VALUE_CLASS}>{totalUnits.toLocaleString()}</p>
          <StatAmount amount={statusAmounts.total} />
        </StatCard>
      ) : null}
      {visible.map((status) => {
        const unread = unreadByCode[status.code] ?? 0;
        const active = filter?.selectedCode === status.code;
        return (
          <StatCard
            key={status.code}
            // Clicking the active card again clears the filter.
            href={filter?.hrefFor(active ? null : status.code)}
            active={active}
          >
            <StatusCodeBadge
              code={status.code}
              name={status.name}
              color={status.color ?? undefined}
              className="max-w-full whitespace-normal text-left"
            />
            <p className={cn(VALUE_CLASS, "relative w-fit")}>
              {status.count.toLocaleString()}
              <SidebarNavCountBadge
                count={unread}
                className="absolute -top-2 -right-5 z-10 mt-0 ml-0"
              />
            </p>
            <StatAmount amount={statusAmounts.byStatus[status.code] ?? 0} />
          </StatCard>
        );
      })}
      {showOffPlanogram && (offPlanogramCount > 0 || showTotal) ? (
        <div
          className={cn(
            "min-w-0 rounded-xl border border-amber-200 bg-amber-50/90 p-3 shadow-sm sm:p-4",
            "dark:border-amber-900/60 dark:bg-amber-950/35",
          )}
        >
          <p className="text-xs font-medium text-amber-900 dark:text-amber-100">Off planogram</p>
          <p className={cn(VALUE_CLASS, "text-amber-950 dark:text-amber-50")}>
            {offPlanogramCount.toLocaleString()}
          </p>
          <StatAmount
            amount={statusAmounts.offPlanogram}
            className="text-amber-950 dark:text-amber-50"
          />
        </div>
      ) : null}
    </div>
  );
}
