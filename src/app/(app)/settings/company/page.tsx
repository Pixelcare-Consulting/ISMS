import {
  requireAuth,
  canManageCompanySettings,
  resolveSessionPlatformOperator,
} from "@/lib/auth/permissions";
import { tenantService } from "@/features/tenants/services/tenant.service";
import { resolveTenantTagline } from "@/features/tenants/types/tenant-branding";
import { resolveLetterheadAssignments } from "@/features/tenants/types/print-letterheads";
import { COMPANY_PAGE_TUTORIAL } from "@/content/page-tutorials/company";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { CompanySettingsForm } from "@/features/settings/components/company-settings-form";
import { PrintLetterheadsForm } from "@/features/settings/components/print-letterheads-form";
import { SettingsSection } from "@/features/settings/components/settings-section";

export default async function CompanySettingsPage() {
  const session = await requireAuth();
  const isPlatformOperator = await resolveSessionPlatformOperator(session.user);
  const tenant = await tenantService.getById(session.user.tenantId);
  const canEdit = canManageCompanySettings(
    session.user.permissions,
    isPlatformOperator,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company Settings"
        tutorial={COMPANY_PAGE_TUTORIAL}
        description="Customize your organization logo, name, ISMS tagline, and the header on printed documents."
      />
      <SettingsSection
        title="Sidebar branding"
        description="These settings update what your team sees in the left navigation."
      >
        <CompanySettingsForm
          initialValues={{
            name: tenant?.name ?? "",
            tagline: tenant?.tagline?.trim() ?? resolveTenantTagline(null),
            logo: tenant?.logo ?? null,
          }}
          slug={tenant?.slug ?? ""}
          canEdit={canEdit}
        />
      </SettingsSection>
      <SettingsSection
        title="Printed documents"
        description="Two letterheads for printed documents. Pick which one each document uses."
      >
        <PrintLetterheadsForm
          initialValues={{
            documentHeader: tenant?.documentHeader ?? "",
            documentHeaderCompanyName: tenant?.documentHeaderCompanyName ?? "",
            secondDocumentHeader: tenant?.secondDocumentHeader ?? "",
            secondDocumentHeaderCompanyName: tenant?.secondDocumentHeaderCompanyName ?? "",
            secondLetterheadLogo: tenant?.secondLetterheadLogo ?? null,
            assignments: resolveLetterheadAssignments(tenant?.printLetterheadAssignments),
          }}
          companyLogo={tenant?.logo ?? null}
          companyName={tenant?.name ?? ""}
          canEdit={canEdit}
        />
      </SettingsSection>
      {/*
        Assistant settings are hidden from company settings on purpose.
        The tenant policy, save action, and default-off behavior stay on the server.
      */}
    </div>
  );
}
