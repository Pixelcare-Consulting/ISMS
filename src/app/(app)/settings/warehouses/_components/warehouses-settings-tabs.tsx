"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  WarehousesKpisStrip,
  matchesWarehouseKpiFilter,
  type WarehouseKpiFilter,
} from "@/app/(app)/settings/warehouses/_components/warehouses-kpis";
import { WarehousesStockPanel } from "@/app/(app)/settings/warehouses/_components/warehouses-stock-panel";
import { WarehousesTable } from "@/app/(app)/settings/warehouses/_components/warehouses-table";

interface LocationRow {
  id: string;
  code: string;
  name: string;
  isDefault: boolean;
}

interface WarehouseRow {
  id: string;
  code: string;
  name: string;
  isMain: boolean;
  locations: LocationRow[];
  _count: { aors: number; pulloutsDestination: number };
}

export type WarehousesTab = "setup" | "stock";

function hrefForTab(tab: WarehousesTab): string {
  return tab === "stock"
    ? "/settings/warehouses?tab=stock"
    : "/settings/warehouses";
}

export function WarehousesSettingsTabs({
  warehouses,
  activeTab,
  canSync,
  kpiFilter,
}: {
  warehouses: WarehouseRow[];
  activeTab: WarehousesTab;
  canSync: boolean;
  /** KPI card filter for the Warehouses tab table. */
  kpiFilter?: WarehouseKpiFilter;
}) {
  const router = useRouter();
  // Stable identity: the table re-syncs its rows whenever this array changes.
  const visibleWarehouses = useMemo(
    () =>
      kpiFilter
        ? warehouses.filter((row) => matchesWarehouseKpiFilter(row, kpiFilter))
        : warehouses,
    [warehouses, kpiFilter],
  );

  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => {
        const next: WarehousesTab = value === "stock" ? "stock" : "setup";
        if (next === activeTab) return;
        router.push(hrefForTab(next));
      }}
    >
      <TabsList className="gap-2">
        <TabsTrigger value="setup">Warehouses</TabsTrigger>
        <TabsTrigger value="stock">Stock</TabsTrigger>
      </TabsList>
      <TabsContent value="setup" className="space-y-6">
        <WarehousesKpisStrip rows={warehouses} selected={kpiFilter} />
        <WarehousesTable warehouses={visibleWarehouses} canSync={canSync} />
      </TabsContent>
      <TabsContent value="stock">
        <WarehousesStockPanel warehouses={warehouses} />
      </TabsContent>
    </Tabs>
  );
}
