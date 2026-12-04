import { MySalesReportPanel } from "@/app/(app)/reports/my-sales/_components/my-sales-report-panel";
import { SALES_REPORT_ACCESS } from "@/features/reports/constants/report-access";
import { requireAnyPermission } from "@/lib/auth/permissions";
import { pageMetadata } from "@/lib/shared/seo";

export const metadata = pageMetadata(
  "My sales",
  "Your branch's sales for a period, with each unit's status and a model total, as a PDF.",
);

export default async function MySalesReportPage() {
  await requireAnyPermission([...SALES_REPORT_ACCESS]);

  return <MySalesReportPanel />;
}
