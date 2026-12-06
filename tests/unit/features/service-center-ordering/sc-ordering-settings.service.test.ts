jest.mock("@/features/audit/services/audit.service", () => ({ auditService: { log: jest.fn() } }));
jest.mock("@/features/service-center-ordering/services/sc-ordering-sap", () => ({
  findSapCustomer: jest.fn(),
  findSapWarehouse: jest.fn(),
}));
jest.mock("@/features/service-center-ordering/repositories/sc-ordering-settings.repository", () => ({
  scOrderingSettingsRepository: {
    findDefaults: jest.fn(),
    listCustomers: jest.fn(),
    findCustomer: jest.fn(),
    addCustomer: jest.fn(),
    listWarehouses: jest.fn(),
    findWarehouse: jest.fn(),
    addWarehouse: jest.fn(),
  },
}));

import { SC_ORDERING_NOT_SET_UP } from "@/features/service-center-ordering/constants";
import { scOrderingSettingsRepository as repo } from "@/features/service-center-ordering/repositories/sc-ordering-settings.repository";
import {
  findSapCustomer,
  findSapWarehouse,
} from "@/features/service-center-ordering/services/sc-ordering-sap";
import { scOrderingSettingsService } from "@/features/service-center-ordering/services/sc-ordering-settings.service";

const defaults = {
  branchCode: "ELG004",
  departmentCode: "CS",
  cogsBranchCode: "ELG004",
};
const customers = [
  { id: "c1", cardCode: "CELG004", cardName: "REPLACEMENT PROGRAM", isPrimary: true },
  { id: "c2", cardCode: "CABC001", cardName: "OTHER", isPrimary: false },
];
const warehouses = [
  { id: "w1", warehouseCode: "FWH14P1F", warehouseName: "PASIG 1ST FLR WAREHOUSE", isPrimary: true },
  { id: "w2", warehouseCode: "FWH07CEB", warehouseName: "FTI CEBU WAREHOUSE", isPrimary: false },
];
const PRIMARY = { cardCode: null, warehouseCode: null };

beforeEach(() => {
  jest.clearAllMocks();
  (repo.findDefaults as jest.Mock).mockResolvedValue(defaults);
  (repo.listCustomers as jest.Mock).mockResolvedValue(customers);
  (repo.listWarehouses as jest.Mock).mockResolvedValue(warehouses);
});

describe("resolvePostingSnapshot", () => {
  it("bills the primary customer from the primary warehouse when none is picked", async () => {
    await expect(scOrderingSettingsService.resolvePostingSnapshot("t1", PRIMARY)).resolves.toEqual({
      sapCardCode: "CELG004",
      sapWarehouseCode: "FWH14P1F",
      sapBranchCode: "ELG004",
      sapDepartmentCode: "CS",
      sapCogsBranchCode: "ELG004",
    });
  });

  it("bills another listed customer when picked", async () => {
    await expect(scOrderingSettingsService.resolvePostingSnapshot("t1", { ...PRIMARY, cardCode: "CABC001" })).resolves.toMatchObject({
      sapCardCode: "CABC001",
    });
  });

  it("ships from another listed warehouse when picked", async () => {
    await expect(
      scOrderingSettingsService.resolvePostingSnapshot("t1", { ...PRIMARY, warehouseCode: "FWH07CEB" }),
    ).resolves.toMatchObject({ sapCardCode: "CELG004", sapWarehouseCode: "FWH07CEB" });
  });

  it("refuses a warehouse that is not listed", async () => {
    await expect(
      scOrderingSettingsService.resolvePostingSnapshot("t1", { ...PRIMARY, warehouseCode: "FWH99XXX" }),
    ).rejects.toThrow("FWH99XXX is not a service center ordering warehouse.");
  });

  it("refuses a customer that is not listed", async () => {
    await expect(scOrderingSettingsService.resolvePostingSnapshot("t1", { ...PRIMARY, cardCode: "CNOPE" })).rejects.toThrow(
      "CNOPE is not a service center ordering customer.",
    );
  });

  it("refuses when no warehouse or no customer is set up", async () => {
    (repo.listWarehouses as jest.Mock).mockResolvedValue([]);
    await expect(scOrderingSettingsService.resolvePostingSnapshot("t1", PRIMARY)).rejects.toThrow(
      SC_ORDERING_NOT_SET_UP,
    );
    (repo.listWarehouses as jest.Mock).mockResolvedValue(warehouses);
    (repo.findDefaults as jest.Mock).mockResolvedValue(null);
    (repo.listCustomers as jest.Mock).mockResolvedValue([]);
    await expect(scOrderingSettingsService.resolvePostingSnapshot("t1", PRIMARY)).rejects.toThrow(
      SC_ORDERING_NOT_SET_UP,
    );
  });
});

describe("resolveWarehouseCode", () => {
  it("picks the primary when none is chosen, and a listed one when chosen", async () => {
    await expect(scOrderingSettingsService.resolveWarehouseCode("t1", null)).resolves.toBe("FWH14P1F");
    await expect(scOrderingSettingsService.resolveWarehouseCode("t1", "FWH07CEB")).resolves.toBe(
      "FWH07CEB",
    );
  });

  it("refuses a warehouse that is not listed", async () => {
    await expect(scOrderingSettingsService.resolveWarehouseCode("t1", "FWH99XXX")).rejects.toThrow(
      "FWH99XXX is not a service center ordering warehouse.",
    );
  });
});

describe("addWarehouse", () => {
  it("stores SAP's name for a known active warehouse", async () => {
    (repo.findWarehouse as jest.Mock).mockResolvedValue(null);
    (findSapWarehouse as jest.Mock).mockResolvedValue({
      warehouseCode: "FWH26ILO",
      warehouseName: "FTI ILOILO WAREHOUSE",
    });
    (repo.addWarehouse as jest.Mock).mockResolvedValue({ id: "w9", warehouseCode: "FWH26ILO" });
    await scOrderingSettingsService.addWarehouse("t1", "u1", "FWH26ILO");
    expect(repo.addWarehouse).toHaveBeenCalledWith("t1", {
      warehouseCode: "FWH26ILO",
      warehouseName: "FTI ILOILO WAREHOUSE",
    });
  });

  it("rejects a code SAP doesn't have as an active warehouse", async () => {
    (repo.findWarehouse as jest.Mock).mockResolvedValue(null);
    (findSapWarehouse as jest.Mock).mockResolvedValue(null);
    await expect(scOrderingSettingsService.addWarehouse("t1", "u1", "FWH00OLD")).rejects.toThrow(
      "SAP has no active warehouse with code FWH00OLD.",
    );
    expect(repo.addWarehouse).not.toHaveBeenCalled();
  });

  it("rejects a duplicate without asking SAP", async () => {
    (repo.findWarehouse as jest.Mock).mockResolvedValue(warehouses[0]);
    await expect(scOrderingSettingsService.addWarehouse("t1", "u1", "FWH14P1F")).rejects.toThrow(
      "FWH14P1F is already in the list.",
    );
    expect(findSapWarehouse).not.toHaveBeenCalled();
  });
});

describe("addCustomer", () => {
  it("stores SAP's name for a known customer", async () => {
    (repo.findCustomer as jest.Mock).mockResolvedValue(null);
    (findSapCustomer as jest.Mock).mockResolvedValue({ cardCode: "CELG004", cardName: "REPLACEMENT PROGRAM" });
    (repo.addCustomer as jest.Mock).mockResolvedValue({ id: "c9", cardCode: "CELG004" });
    await scOrderingSettingsService.addCustomer("t1", "u1", "CELG004");
    expect(repo.addCustomer).toHaveBeenCalledWith("t1", {
      cardCode: "CELG004",
      cardName: "REPLACEMENT PROGRAM",
    });
  });

  it("rejects a code SAP doesn't have as a customer", async () => {
    (repo.findCustomer as jest.Mock).mockResolvedValue(null);
    (findSapCustomer as jest.Mock).mockResolvedValue(null);
    await expect(scOrderingSettingsService.addCustomer("t1", "u1", "VSUP01")).rejects.toThrow(
      "SAP has no customer with code VSUP01.",
    );
    expect(repo.addCustomer).not.toHaveBeenCalled();
  });

  it("rejects a duplicate without asking SAP", async () => {
    (repo.findCustomer as jest.Mock).mockResolvedValue(customers[0]);
    await expect(scOrderingSettingsService.addCustomer("t1", "u1", "CELG004")).rejects.toThrow(
      "CELG004 is already in the list.",
    );
    expect(findSapCustomer).not.toHaveBeenCalled();
  });
});
