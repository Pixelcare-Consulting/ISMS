import { warehouseAddress } from "@/features/sap/services/sap-warehouse-type";

describe("warehouseAddress", () => {
  it("joins the filled Address-tab fields and drops a Street that repeats the warehouse name", () => {
    const row = {
      Street: "ABENSON ALTURAS BOHOL",
      StreetNo: null,
      Block: "3F Alturas Mall C.P.G. Avenue",
      BuildingFloorRoom: null,
      City: "TAGBILARAN",
      County: "BOHOL",
      State: null,
      ZipCode: null,
      Country: null,
    };
    expect(warehouseAddress(row, "ABENSON ALTURAS BOHOL")).toBe(
      "3F Alturas Mall C.P.G. Avenue, TAGBILARAN, BOHOL",
    );
  });

  it("keeps a real street and skips a part repeating an earlier one", () => {
    const row = { StreetNo: "12", Street: "Rizal St.", City: "Cebu City", County: "cebu city", ZipCode: "6000" };
    expect(warehouseAddress(row, "ABENSON SM CEBU")).toBe("12, Rizal St., Cebu City, 6000");
  });

  it("is null when the Address tab is empty", () => {
    expect(warehouseAddress({ Street: "  ", City: null }, "X")).toBeNull();
  });
});
