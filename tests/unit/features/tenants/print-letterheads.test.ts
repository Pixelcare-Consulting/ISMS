import { tenantRepository } from "@/features/tenants/repositories/tenant.repository";
import { tenantService } from "@/features/tenants/services/tenant.service";
import { PRINT_DOCUMENTS, resolveLetterheadAssignments } from "@/features/tenants/types/print-letterheads";

jest.mock("@/features/tenants/repositories/tenant.repository", () => ({
  tenantRepository: { findById: jest.fn(), updatePrintLetterheads: jest.fn() },
}));
jest.mock("@/features/audit/services/audit.service", () => ({
  auditService: { log: jest.fn() },
}));

const findById = tenantRepository.findById as jest.Mock;

const tenant = {
  id: "t1",
  name: "Acme",
  logo: "data:image/png;base64,MAIN",
  documentHeader: "Main office\nTel. 1",
  documentHeaderCompanyName: "Finden Technologies Inc.",
  secondDocumentHeader: "Warehouse\nTel. 2",
  secondDocumentHeaderCompanyName: "Elgrade Incorporated",
  secondLetterheadLogo: "data:image/png;base64,ALT",
  printLetterheadAssignments: { DELIVERY: "SECONDARY" },
};

describe("resolveLetterheadAssignments", () => {
  it("uses Header 1 for every printable when nothing is stored", () => {
    const resolved = resolveLetterheadAssignments(null);
    expect(PRINT_DOCUMENTS.every((document) => resolved[document] === "PRIMARY")).toBe(true);
  });

  it("keeps valid choices and drops unknown keys and values", () => {
    const resolved = resolveLetterheadAssignments({ ATR: "SECONDARY", ODRF: "THIRD", OTHER: "SECONDARY" });
    expect(resolved.ATR).toBe("SECONDARY");
    expect(resolved.ODRF).toBe("PRIMARY");
    expect(resolved).not.toHaveProperty("OTHER");
  });
});

describe("tenantService.getPrintLetterhead", () => {
  beforeEach(() => findById.mockReset());

  it("prints Header 1 for an unassigned printable", async () => {
    findById.mockResolvedValue(tenant);
    await expect(tenantService.getPrintLetterhead("t1", "PULLOUT_SLIP")).resolves.toEqual({
      logo: "data:image/png;base64,MAIN",
      companyName: "Finden Technologies Inc.",
      headerName: "Finden Technologies Inc.",
      lines: ["Main office", "Tel. 1"],
    });
  });

  it("prints Header 2 with its own logo where assigned", async () => {
    findById.mockResolvedValue(tenant);
    await expect(tenantService.getPrintLetterhead("t1", "DELIVERY")).resolves.toEqual({
      logo: "data:image/png;base64,ALT",
      companyName: "Elgrade Incorporated",
      headerName: "Elgrade Incorporated",
      lines: ["Warehouse", "Tel. 2"],
    });
  });

  it("uses the company logo for Header 2 without its own", async () => {
    findById.mockResolvedValue({ ...tenant, secondLetterheadLogo: null });
    const letterhead = await tenantService.getPrintLetterhead("t1", "DELIVERY");
    expect(letterhead?.logo).toBe("data:image/png;base64,MAIN");
    expect(letterhead?.lines).toEqual(["Warehouse", "Tel. 2"]);
  });

  it("falls back to Header 1 while Header 2 is not set up", async () => {
    findById.mockResolvedValue({
      ...tenant,
      secondDocumentHeader: null,
      secondDocumentHeaderCompanyName: null,
      secondLetterheadLogo: null,
    });
    const letterhead = await tenantService.getPrintLetterhead("t1", "DELIVERY");
    expect(letterhead?.lines).toEqual(["Main office", "Tel. 1"]);
  });

  it("uses the tenant name in document text when the header has no company name", async () => {
    findById.mockResolvedValue({ ...tenant, documentHeaderCompanyName: null });
    const letterhead = await tenantService.getPrintLetterhead("t1", "PULLOUT_SLIP");
    expect(letterhead?.companyName).toBe("Acme");
    expect(letterhead?.headerName).toBeNull();
  });
});
