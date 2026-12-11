import { PageHeader } from "@/app/(app)/_components/page-header";
import { DefectApprovalsTable } from "@/app/(app)/inventory/defect-approvals/_components/defect-approvals-table";
import { parseTablePageSize } from "@/components/data-table/table-page-size";
import { listPendingInventoryDefectsAction } from "@/features/inventory/actions/defect.actions";
import { DEFECT_APPROVE_PERMISSION } from "@/features/inventory/lib/defect-approver";
import { requirePermission } from "@/lib/auth/permissions";
import { pageMetadata } from "@/lib/shared/seo";

export const metadata = pageMetadata(
  "Defect approvals",
  "Approve or reject pending defect reports for your branches.",
);

interface DefectApprovalsPageProps {
  searchParams: Promise<{
    page?: string;
    limit?: string;
  }>;
}

export default async function DefectApprovalsPage({
  searchParams,
}: DefectApprovalsPageProps) {
  await requirePermission(DEFECT_APPROVE_PERMISSION);
  const params = await searchParams;
  const result = await listPendingInventoryDefectsAction({
    page: Number(params.page) || 1,
    limit: parseTablePageSize(params.limit),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Defect approvals"
        description="Pending defect reports for your branches. Approve marks the unit defective. Reject leaves the unit as it is."
      />
      <DefectApprovalsTable result={result} />
    </div>
  );
}
