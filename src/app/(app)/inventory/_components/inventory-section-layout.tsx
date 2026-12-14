"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";

import type { PageTutorialContent } from "@/components/page-tutorial/types";
import { SectionLayout } from "@/components/navigation/section-layout";
import { resolveRouteTitle } from "@/config/route-titles";
import { INVENTORY_PAGE_TUTORIAL } from "@/content/page-tutorials/inventory";
import { MONTHLY_SIR_PAGE_TUTORIAL } from "@/content/page-tutorials/monthly-sir";
import { STOCK_COUNT_PAGE_TUTORIAL } from "@/content/page-tutorials/stock-count";
import { WAREHOUSE_STOCK_PAGE_TUTORIAL } from "@/content/page-tutorials/warehouse-stock";

function resolveInventoryTutorial(pathname: string): PageTutorialContent {
  if (pathname.startsWith("/inventory/monthly-sir")) {
    return MONTHLY_SIR_PAGE_TUTORIAL;
  }
  if (pathname.startsWith("/inventory/stock-count")) {
    return STOCK_COUNT_PAGE_TUTORIAL;
  }
  if (pathname.startsWith("/inventory/warehouse-stock")) {
    return WAREHOUSE_STOCK_PAGE_TUTORIAL;
  }
  return INVENTORY_PAGE_TUTORIAL;
}

function resolveInventoryDescription(pathname: string): string {
  if (pathname.startsWith("/inventory/monthly-sir")) {
    return "Scan branch serials, build and upload the P-COUNT workbook, then review variances.";
  }
  if (pathname.startsWith("/inventory/stock-count")) {
    return "Physical count sessions (P-Count) to align shelf and system stock.";
  }
  if (pathname.startsWith("/inventory/warehouse-stock")) {
    return "Serial numbers held in warehouses. Branch shelf stock stays under Stock units.";
  }
  if (pathname.startsWith("/inventory/serial-numbers")) {
    return "Every serial on its own row — search, filter, and open one to trace its lifecycle. Use By model for the older quantity-by-SKU view.";
  }
  if (pathname.startsWith("/inventory/v2")) {
    return "Start with branches that need attention, open a branch, then mark display units or send defects for approval. Branch Inventory stays as it is.";
  }
  if (pathname.startsWith("/inventory/defect-approvals")) {
    return "Pending defect reports for your branches. Approve marks the unit defective. Reject leaves the unit as it is.";
  }
  return "Serialized units by branch.";
}

const InventoryHeaderAsideContext = createContext<(node: ReactNode) => void>(() => {});

/** Place a node on the inventory page title row. Cleared when the caller unmounts. */
export function useInventoryHeaderAsideSetter(): (node: ReactNode) => void {
  return useContext(InventoryHeaderAsideContext);
}

export function InventorySectionLayout({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();
  const tutorial = resolveInventoryTutorial(pathname);
  const title = resolveRouteTitle(pathname) ?? "Inventory";
  const [titleAside, setTitleAside] = useState<ReactNode>(null);

  return (
    <InventoryHeaderAsideContext.Provider value={setTitleAside}>
      <SectionLayout
        title={title}
        description={resolveInventoryDescription(pathname)}
        tutorial={tutorial}
        titleAside={titleAside}
      >
        {children}
      </SectionLayout>
    </InventoryHeaderAsideContext.Provider>
  );
}
