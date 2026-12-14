import { PageHeader } from "@/app/(app)/_components/page-header";
import { MySalesReportPanel } from "@/app/(app)/sales/my-sales/_components/my-sales-report-panel";
import { MY_SALES_ACCESS } from "@/features/sales/constants/my-sales-permissions";
import { requireAnyPermission } from "@/lib/auth/permissions";
import { pageMetadata } from "@/lib/shared/seo";

const MY_SALES_DESCRIPTION =
  "Your branch's sales for a period, with each unit's status and a model total, exported as a PDF.";

export const metadata = pageMetadata("My sales", MY_SALES_DESCRIPTION);

export default async function MySalesPage() {
  await requireAnyPermission([...MY_SALES_ACCESS]);

  return (
    <div className="space-y-6">
      <PageHeader title="My sales" description={MY_SALES_DESCRIPTION} />
      <MySalesReportPanel />
    </div>
  );
}
