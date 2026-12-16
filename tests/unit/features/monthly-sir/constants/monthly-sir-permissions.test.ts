import { appModules } from "@/config/app-modules";
import { groupPermissionsByModule } from "@/features/roles/lib/group-permissions-by-module";
import {
  INVENTORY_MANAGE_SLUG,
  MONTHLY_SIR_APPROVE_EXTRA_SLUG,
  MONTHLY_SIR_APPROVE_SLUG,
  MONTHLY_SIR_PERMISSION_CATALOG,
  MONTHLY_SIR_RECOUNT_SLUG,
  MONTHLY_SIR_UPLOAD_SLUG,
  MONTHLY_SIR_VIEW_SLUG,
  resolveMonthlySirCapabilities,
} from "@/features/monthly-sir/constants/monthly-sir-permissions";
import { matchesTableSearch } from "@/utils/match-table-search";

describe("Monthly SIR permission card", () => {
  it("keeps View as the menu permission and lists each P-COUNT action", () => {
    const monthlySir = appModules.find((module) => module.id === "inventory_monthly_sir");
    expect(monthlySir?.navPermission).toBe(MONTHLY_SIR_VIEW_SLUG);
    expect(monthlySir?.actions.map((action) => action.label)).toEqual([
      "View",
      "Download template",
      "Scan serials",
      "Upload P-COUNT",
      "Upload P-COUNT (Scheduled) — promodiser",
      "Upload P-COUNT (Not Scheduled) — Team Leader",
      "Generate variance",
      "Open P-Count",
      "Recount",
      "Approve",
      "Approve extra monthly count",
    ]);
    expect(
      matchesTableSearch("PCount", [monthlySir?.name, monthlySir?.description]),
    ).toBe(true);
    expect(
      matchesTableSearch("P-COUNT", [monthlySir?.name, monthlySir?.description]),
    ).toBe(true);
  });

  it("shows those checkboxes on the Monthly SIR card", () => {
    const groups = groupPermissionsByModule(
      MONTHLY_SIR_PERMISSION_CATALOG.map((permission) => ({
        id: permission.slug,
        slug: permission.slug,
        name: permission.name,
      })),
    );
    const card = groups.find((group) => group.moduleName === "Monthly SIR");
    expect(card?.permissions.map((permission) => permission.label)).toEqual([
      "View",
      "Download template",
      "Scan serials",
      "Upload P-COUNT",
      "Generate variance",
      "Open P-Count",
      "Recount",
      "Approve",
      "Approve extra monthly count",
    ]);
  });

  it("does not let View alone upload", () => {
    expect(resolveMonthlySirCapabilities([MONTHLY_SIR_VIEW_SLUG]).canUpload).toBe(false);
    expect(resolveMonthlySirCapabilities([MONTHLY_SIR_VIEW_SLUG]).canApprove).toBe(false);
    expect(
      resolveMonthlySirCapabilities([MONTHLY_SIR_VIEW_SLUG, MONTHLY_SIR_UPLOAD_SLUG]).canUpload,
    ).toBe(true);
  });

  it("requires Approve extra monthly count and does not treat Approve or Manage inventory as that permission", () => {
    expect(MONTHLY_SIR_PERMISSION_CATALOG).toContainEqual({
      slug: MONTHLY_SIR_APPROVE_EXTRA_SLUG,
      name: "Approve extra monthly count",
    });
    expect(
      resolveMonthlySirCapabilities([MONTHLY_SIR_APPROVE_SLUG]).canApproveExtra,
    ).toBe(false);
    expect(resolveMonthlySirCapabilities([INVENTORY_MANAGE_SLUG]).canApproveExtra).toBe(
      false,
    );
    expect(resolveMonthlySirCapabilities([MONTHLY_SIR_APPROVE_SLUG]).canApprove).toBe(true);
    expect(
      resolveMonthlySirCapabilities([MONTHLY_SIR_APPROVE_EXTRA_SLUG]).canApproveExtra,
    ).toBe(true);
    expect(
      resolveMonthlySirCapabilities([MONTHLY_SIR_APPROVE_EXTRA_SLUG]).canApprove,
    ).toBe(false);
  });

  it("requires the recount checkbox and does not treat View or inventory manage as recount", () => {
    expect(MONTHLY_SIR_PERMISSION_CATALOG.map((permission) => permission.slug)).toContain(
      MONTHLY_SIR_RECOUNT_SLUG,
    );
    expect(resolveMonthlySirCapabilities([MONTHLY_SIR_VIEW_SLUG]).canRecount).toBe(false);
    expect(resolveMonthlySirCapabilities([INVENTORY_MANAGE_SLUG]).canRecount).toBe(false);
    expect(resolveMonthlySirCapabilities([MONTHLY_SIR_RECOUNT_SLUG]).canRecount).toBe(true);
  });
});
