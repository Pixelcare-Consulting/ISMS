import { SalesReportPanel } from "@/app/(app)/reports/sales/_components/sales-report-panel";
import { requireAnyPermission } from "@/lib/auth/permissions";
import { pageMetadata } from "@/lib/shared/seo";

export const metadata = pageMetadata(
  "Sales & Returns",
  "Branch sales, including your branches' sales, with model price, creator, and sale details.",
);

export default async function SalesReportPage() {
  await requireAnyPermission(["reports.view", "sales.create"]);

  return <SalesReportPanel />;
}
