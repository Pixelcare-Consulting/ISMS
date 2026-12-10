"use client";

import { usePathname } from "next/navigation";

import type { PageTutorialContent } from "@/components/page-tutorial/types";
import { SectionLayout } from "@/components/navigation/section-layout";
import { resolveRouteTitle } from "@/config/route-titles";
import { OFFICIAL_SALES_PAGE_TUTORIAL } from "@/content/page-tutorials/official-sales";

function resolveReportsTutorial(
  pathname: string,
): PageTutorialContent | undefined {
  if (pathname.startsWith("/reports/official-sales")) {
    return OFFICIAL_SALES_PAGE_TUTORIAL;
  }
  return undefined;
}

function resolveReportsDescription(pathname: string): string {
  if (pathname.startsWith("/reports/official-sales")) {
    return "Upload dealer DR files to a staging table, then process SALE (STK→SLD) or RETURN (SLD/RSV→STK) per serial.";
  }
  if (pathname.startsWith("/reports/my-sales")) {
    return "Each sale line, including your branches' sales, with price, who created it, and branch details.";
  }
  if (pathname.startsWith("/reports/sales")) {
    return "Each sale line, including your branches' sales, with price, who created it, and branch details.";
  }
  if (pathname.startsWith("/reports/order-summary")) {
    return "Every order request for a day or range, by status, with requested and approved totals.";
  }
  if (pathname.startsWith("/reports/processed-orders")) {
    return "Approved order lines with quantities, approver, and branch details.";
  }
  if (pathname.startsWith("/reports/transfers")) {
    return "Each transfer line with request, approval, and acceptance.";
  }
  if (pathname.startsWith("/reports/daily-stock")) {
    return "Planogram stock and units sold for one day or a date range. On-hand is today's count.";
  }
  if (pathname.startsWith("/reports/pcount")) {
    return "Closed physical stock counts (P-Count) by branch and date — line counts, variances, and links to session detail.";
  }
  if (pathname.startsWith("/reports/inventory")) {
    return "Branch stock with a quantity summary and one row per serial.";
  }
  if (pathname.startsWith("/reports/aging")) {
    return "Concession inventory by age, with totals, age groups, and each serial.";
  }
  if (pathname.startsWith("/reports/demand-planning")) {
    return "Network coverage for the latest generated or released demand plan — KPIs, DII by stage, mix, and branch roll-up.";
  }
  if (pathname.startsWith("/reports/dii")) {
    return "Days of inventory by branch for a sales period, compared with the branch target.";
  }
  if (pathname.startsWith("/reports/pull-outs")) {
    return "Branch pull-outs by status and date, each with its units, reasons and SAP documents. Download the same rows as CSV.";
  }
  if (pathname.startsWith("/reports/branch-returns")) {
    return "Branch returns and replacements, including the replacement unit when one was issued.";
  }
  if (pathname.startsWith("/reports/service-returns")) {
    return "Service returns and replacements, with the service center and the problem.";
  }
  if (pathname.startsWith("/reports/variance-discrepancy")) {
    return "Closed stock counts you can see, including units that matched. Filter by when the count closed, and by one dealer or all dealers.";
  }
  if (pathname.startsWith("/reports/consolidated-discrepancy")) {
    return "Closed stock-count lines for the branches you can see, over the dates you choose.";
  }
  return "CSV exports aligned with BRS / xlsx report sheets.";
}

export function ReportsSectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const title = resolveRouteTitle(pathname) ?? "Reports";

  return (
    <SectionLayout
      title={title}
      description={resolveReportsDescription(pathname)}
      tutorial={resolveReportsTutorial(pathname)}
    >
      {children}
    </SectionLayout>
  );
}
