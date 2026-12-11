import { listPendingInventoryDefectsAction } from "@/features/inventory/actions/defect.actions";

let mockPermissions: string[] = [];

jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));

jest.mock("@/lib/auth/permissions", () => {
  const session = () => ({
    user: { id: "user-1", tenantId: "tenant-1", permissions: mockPermissions },
  });
  return {
    hasPermission: (permissions: string[] | undefined, slug: string) =>
      Boolean(permissions?.includes(slug)),
    requirePermission: jest.fn(async (slug: string) => {
      if (!mockPermissions.includes(slug)) throw new Error("FORBIDDEN");
      return session();
    }),
  };
});

jest.mock("@/lib/database/client", () => ({ prisma: {} }));

jest.mock("@/lib/storage", () => ({
  buildDefectReportPhotoPath: jest.fn(),
  getObjectStorage: jest.fn(),
}));

const listPendingForUser = jest.fn();

jest.mock("@/features/inventory/services/defect.service", () => ({
  defectService: {
    listPendingForUser: (...args: unknown[]) => listPendingForUser(...args),
  },
}));

const STORAGE_PATH = "defect-report-photos/tenants/t/crack.jpg";

describe("listPendingInventoryDefectsAction", () => {
  beforeEach(() => {
    listPendingForUser.mockReset();
    listPendingForUser.mockResolvedValue({
      items: [
        {
          id: "report-1",
          reason: "Cracked screen",
          remarks: "Front glass",
          reportedAt: new Date("2026-12-11T08:00:00.000Z"),
          branch: { id: "branch-1", name: "Makati", sapCode: "MKT" },
          serialNumber: {
            id: "serial-1",
            serialNo: "SN-100",
            model: { skuCode: "SKU-1", name: "Model A" },
          },
          reporter: { id: "user-2", name: "Ana", email: "ana@example.com" },
          photos: [
            {
              id: "photo-1",
              fileName: "crack.jpg",
              storagePath: STORAGE_PATH,
              mimeType: "image/jpeg",
              sizeBytes: 1200,
              sortOrder: 0,
            },
          ],
          branchInventoryId: "inventory-1",
        },
      ],
      total: 1,
    });
  });

  it("refuses the list without inventory.defect.approve", async () => {
    mockPermissions = ["inventory.manage", "inventory.view"];
    await expect(listPendingInventoryDefectsAction()).rejects.toThrow("FORBIDDEN");
    expect(listPendingForUser).not.toHaveBeenCalled();
  });

  it("lists pending reports and maps each photo to the defect photo URL", async () => {
    mockPermissions = ["inventory.defect.approve"];
    const result = await listPendingInventoryDefectsAction();
    expect(listPendingForUser).toHaveBeenCalledWith(
      "tenant-1",
      "user-1",
      ["inventory.defect.approve"],
      { page: undefined, limit: 10 },
    );
    expect(result.items[0]?.photos[0]).toEqual({
      id: "photo-1",
      fileName: "crack.jpg",
      url: `/api/inventory/defect-photos?path=${encodeURIComponent(STORAGE_PATH)}`,
    });
  });
});
