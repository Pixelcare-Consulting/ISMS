jest.mock("@react-pdf/renderer", () => ({
  Document: ({ children }: { children: unknown }) => children,
  Page: ({ children }: { children: unknown }) => children,
  Text: ({ children }: { children: unknown }) => children,
  View: ({ children }: { children: unknown }) => children,
  StyleSheet: { create: <T,>(styles: T): T => styles },
  renderToBuffer: jest.fn(async () => Buffer.from("%PDF-1.4\n")),
}));

import { renderToBuffer } from "@react-pdf/renderer";

import {
  composePermissionSlug,
  getAppModuleById,
  parsePermissionSlug,
} from "@/config/app-modules";
import { appNavigation, isNavSubGroup } from "@/config/app-navigation";
import { MY_SALES_VIEW_SLUG } from "@/features/sales/constants/my-sales-permissions";
import { resolveRouteTitle } from "@/config/route-titles";
import { mySalesStatusText } from "@/features/reports/lib/my-sales-status";
import { renderMySalesPdf } from "@/features/reports/services/my-sales-pdf";

describe("My Sales report", () => {
  function salesSubGroupOf(groupLabel: string) {
    const group = appNavigation.find(
      (entry) => entry.type === "group" && entry.label === groupLabel,
    );
    if (!group || group.type !== "group") return null;
    const sub = group.items.find((item) => isNavSubGroup(item) && item.label === "Sales");
    return sub && isNavSubGroup(sub) ? sub : null;
  }

  it("sits under Sales & Returns, not Reports", () => {
    const salesSubGroup = salesSubGroupOf("Sales & Returns");
    expect(salesSubGroup).not.toBeNull();
    expect(salesSubGroup?.items.find((link) => link.href === "/sales/my-sales")).toEqual(
      expect.objectContaining({
        href: "/sales/my-sales",
        label: "My sales",
        anyPermissions: ["sales.my_sales.view"],
      }),
    );

    const reportLinks = salesSubGroupOf("Reports")?.items ?? [];
    expect(reportLinks.some((link) => link.label === "My sales")).toBe(false);
    expect(resolveRouteTitle("/sales/my-sales")).toBe("My sales");
  });

  it("has its own Roles checkbox under Sales & Returns", () => {
    const mySalesModule = getAppModuleById("my_sales");
    expect(mySalesModule).toEqual(
      expect.objectContaining({
        area: "Sales & Returns",
        route: "/sales/my-sales",
        navPermission: MY_SALES_VIEW_SLUG,
      }),
    );
    expect(composePermissionSlug("my_sales", "view")).toBe(MY_SALES_VIEW_SLUG);
    expect(parsePermissionSlug(MY_SALES_VIEW_SLUG)).toEqual({
      module: mySalesModule,
      action: "view",
    });
    // Branch sales keeps its own slugs.
    expect(parsePermissionSlug("sales.create").module?.id).toBe("sales");
  });

  it("maps status codes including Official Delete", () => {
    expect(
      mySalesStatusText({
        statusCode: "SLD",
        hasCompletedReturn: false,
        replacementTransacted: false,
      }),
    ).toBe("Sold");
    expect(
      mySalesStatusText({
        statusCode: "RSV",
        hasCompletedReturn: false,
        replacementTransacted: false,
      }),
    ).toBe("Reserve Sold");
    expect(
      mySalesStatusText({
        statusCode: "OFS",
        hasCompletedReturn: false,
        replacementTransacted: false,
      }),
    ).toBe("Official Sold");
    expect(
      mySalesStatusText({
        statusCode: "OFD",
        hasCompletedReturn: false,
        replacementTransacted: false,
      }),
    ).toBe("Official Delete");
    expect(
      mySalesStatusText({
        statusCode: "SLD",
        hasCompletedReturn: true,
        replacementTransacted: false,
      }),
    ).toBe("Returned");
    expect(
      mySalesStatusText({
        statusCode: "SLD",
        hasCompletedReturn: true,
        replacementTransacted: true,
      }),
    ).toBe("Replaced");
  });

  it("passes the My Sales document to renderToBuffer", async () => {
    const buffer = await renderMySalesPdf({
      branchName: "ABENSON AYALA CEBU",
      generatedBy: "Ada Lovelace",
      generatedAt: "2026-12-14 10:00",
      salesPeriod: "2026-12-01 to 2026-12-14",
      lines: [
        [
          "Sold",
          "2026-12-10",
          "Jane Doe",
          "ABENSON AYALA CEBU",
          "PS One",
          "BrandX",
          "32STV101",
          "SN-1001",
          "10023",
          "VSO-1",
          "12,500.00",
          "CASH",
          "SOLO",
          "PICKUP",
        ],
      ],
      totals: [
        ["32STV101", "1", "12,500.00", "12,500.00"],
        ["TOTAL", "1", "12,500.00", "12,500.00"],
      ],
    });

    expect(renderToBuffer).toHaveBeenCalledTimes(1);
    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });
});
