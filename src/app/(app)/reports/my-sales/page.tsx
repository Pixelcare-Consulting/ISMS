import { redirect } from "next/navigation";

import { SALES_REPORT_ACCESS } from "@/features/reports/constants/report-access";
import { requireAnyPermission } from "@/lib/auth/permissions";
import { pageMetadata } from "@/lib/shared/seo";

export const metadata = pageMetadata(
  "Sales & Returns",
  "Branch sales, including the sales that used to be listed under My sales.",
);

/** My sales is part of Sales & Returns. Old links land on that report. */
export default async function MySalesReportPage() {
  await requireAnyPermission([...SALES_REPORT_ACCESS]);
  redirect("/reports/sales");
}
