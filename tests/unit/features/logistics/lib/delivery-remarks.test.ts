jest.mock("@/lib/auth/auth", () => ({ auth: jest.fn() }));
jest.mock("@/lib/auth", () => ({ auth: jest.fn(), signOutServer: jest.fn() }));
jest.mock("@/lib/auth/permissions", () => ({
  hasPermission: (permissions: string[] | undefined, slug: string) =>
    Boolean(permissions?.includes(slug)),
}));

import { parsePermissionSlug } from "@/config/app-modules";
import { resolveLogisticsCapabilities } from "@/features/logistics/constants/logistics-permissions";
import {
  DELIVERY_REMARKS_MAX,
  deliveryRemarksSchema,
} from "@/features/logistics/lib/delivery-remarks";
import { resolveScLogisticsCapabilities } from "@/features/service-center-ops/constants/sc-permissions";

describe("delivery remarks", () => {
  it("trims the text and clears blank remarks to null", () => {
    expect(deliveryRemarksSchema.parse("  late truck  ")).toBe("late truck");
    expect(deliveryRemarksSchema.parse("   ")).toBeNull();
    expect(deliveryRemarksSchema.parse("")).toBeNull();
  });

  it("rejects non-text and over-long remarks", () => {
    expect(deliveryRemarksSchema.safeParse(42).success).toBe(false);
    expect(deliveryRemarksSchema.safeParse("x".repeat(DELIVERY_REMARKS_MAX + 1)).success).toBe(false);
  });

  it("unlocks Save only with its own checkbox", () => {
    for (const slug of ["logistics.view", "logistics.manage", "logistics.delivery.dispatch"]) {
      expect(resolveLogisticsCapabilities([slug]).canEditDeliveryRemarks).toBe(false);
    }
    expect(resolveLogisticsCapabilities(["logistics.delivery.remarks"]).canEditDeliveryRemarks).toBe(true);

    for (const slug of ["service_centers.logistics.view", "service_centers.logistics.manage"]) {
      expect(resolveScLogisticsCapabilities([slug]).canEditDeliveryRemarks).toBe(false);
    }
    expect(
      resolveScLogisticsCapabilities(["service_centers.logistics.remarks"]).canEditDeliveryRemarks,
    ).toBe(true);
  });

  it("shows each checkbox under its delivery module in Roles", () => {
    expect(parsePermissionSlug("logistics.delivery.remarks")).toMatchObject({
      module: { id: "logistics_delivery" },
      action: "remarks",
    });
    expect(parsePermissionSlug("service_centers.logistics.remarks")).toMatchObject({
      module: { id: "service_centers_logistics" },
      action: "remarks",
    });
  });
});
