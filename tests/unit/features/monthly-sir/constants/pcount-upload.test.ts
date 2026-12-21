import { MONTHLY_SIR_VARIANCE_LABELS } from "@/features/monthly-sir/constants/monthly-sir";
import {
  isPcountUploadStatus,
  normalizePcountUploadStatus,
  pcountDisplayRemark,
  pcountFileStatus,
  pcountMissingRemark,
  pcountRemarkForUploadedRow,
  serialFromUncataloguedVariance,
  uncataloguedSerialVarianceDescription,
  uploadedPcountStatusText,
} from "@/features/monthly-sir/constants/pcount-upload";

const INVENTORY_CODES = [
  "DIT",
  "STK",
  "DU",
  "SLD",
  "OFS",
  "RSV",
  "DEF",
  "FPO",
  "FW",
  "FTR",
  "PO",
  "ODRF",
  "NEW1",
];

describe("P-Count upload statuses and variance remarks", () => {
  it("accepts tenant inventory codes and maps For Transfer to FTR", () => {
    expect(isPcountUploadStatus("DEF", INVENTORY_CODES)).toBe(true);
    expect(isPcountUploadStatus("stk", INVENTORY_CODES)).toBe(true);
    expect(isPcountUploadStatus("SLD", INVENTORY_CODES)).toBe(true);
    expect(isPcountUploadStatus("NEW1", INVENTORY_CODES)).toBe(true);
    expect(isPcountUploadStatus("For Transfer", INVENTORY_CODES)).toBe(true);
    expect(isPcountUploadStatus("FOR_TRANSFER", INVENTORY_CODES)).toBe(true);
    expect(isPcountUploadStatus("FOR-TRANSFER", INVENTORY_CODES)).toBe(true);
    expect(normalizePcountUploadStatus("Transfer")).toBe("FTR");
    expect(isPcountUploadStatus("VAR", INVENTORY_CODES)).toBe(false);
    expect(isPcountUploadStatus("Nope", INVENTORY_CODES)).toBe(false);
  });

  it("names the file status and the live status in the remark", () => {
    expect(
      pcountRemarkForUploadedRow({
        pcount: "STK",
        atBranch: true,
        systemStatus: "STK",
      }),
    ).toBe("IN FILE AND IN STK");

    expect(
      pcountRemarkForUploadedRow({
        pcount: "DEF",
        atBranch: true,
        systemStatus: "DEF",
      }),
    ).toBe("IN FILE AND IN DEF");

    expect(
      pcountRemarkForUploadedRow({
        pcount: "DU",
        atBranch: true,
        systemStatus: "DU",
      }),
    ).toBe("IN FILE AND IN DU");

    expect(
      pcountRemarkForUploadedRow({
        pcount: "DEF",
        atBranch: true,
        systemStatus: "STK",
      }),
    ).toBe("IN FILE NOT IN DEF");

    expect(
      pcountRemarkForUploadedRow({
        pcount: "For Transfer",
        atBranch: true,
        systemStatus: "STK",
      }),
    ).toBe("IN FILE NOT IN FTR");

    expect(
      pcountRemarkForUploadedRow({
        pcount: "STK",
        atBranch: false,
        systemStatus: null,
      }),
    ).toBe("IN FILE NOT IN STK");

    expect(pcountMissingRemark("RSV")).toBe("RSV NOT IN FILE");
    expect(pcountMissingRemark("PO")).toBe("PO NOT IN FILE");
    expect(pcountMissingRemark("DIT")).toBe("DIT");
    expect(pcountMissingRemark("")).toBe(MONTHLY_SIR_VARIANCE_LABELS.missing);
  });

  it("derives labels from the line and variance, including older P-COUNT notes", () => {
    expect(
      pcountDisplayRemark({
        expectedInCount: true,
        lineStatus: "counted",
        notes: "P-COUNT: STK",
      }),
    ).toBe("IN FILE AND IN STK");

    expect(
      pcountDisplayRemark({
        expectedInCount: true,
        lineStatus: "counted",
        notes: "P-COUNT: DEF",
      }),
    ).toBe("IN FILE AND IN STK");

    expect(
      pcountDisplayRemark({
        expectedInCount: true,
        lineStatus: "variance",
        varianceType: "status_mismatch",
        notes: "P-COUNT: VAR",
      }),
    ).toBe("IN FILE NOT IN STK");

    expect(
      pcountDisplayRemark({
        expectedInCount: false,
        lineStatus: "variance",
        varianceType: "surplus",
        notes: "P-COUNT: VAR",
      }),
    ).toBe("IN FILE NOT IN STK");

    expect(
      pcountDisplayRemark({
        expectedInCount: true,
        lineStatus: "variance",
        varianceType: "missing",
        notes: "P-COUNT: VAR",
      }),
    ).toBe("STK NOT IN FILE");

    expect(
      pcountDisplayRemark({
        expectedInCount: true,
        lineStatus: "variance",
        varianceType: "status_mismatch",
        notes: "IN FILE AND IN DEF",
      }),
    ).toBe("IN FILE AND IN DEF");

    expect(
      pcountDisplayRemark({
        expectedInCount: true,
        lineStatus: "variance",
        varianceType: "missing",
        notes: "PO NOT IN FILE",
      }),
    ).toBe("PO NOT IN FILE");

    expect(
      pcountDisplayRemark({
        expectedInCount: true,
        lineStatus: "pending",
        notes: null,
      }),
    ).toBe("");

    expect(pcountFileStatus({ notes: "P-COUNT: DEF" })).toBe("DEF");
    expect(pcountFileStatus({ notes: "P-COUNT: VAR" })).toBe("");
    expect(pcountFileStatus({ countedStatusCode: "FTR", notes: "P-COUNT: STK" })).toBe("FTR");
    expect(pcountFileStatus({ notes: "IN FILE NOT IN DU" })).toBe("DU");
    expect(pcountFileStatus({ notes: "IN FILE AND IN STK" })).toBe("STK");
    expect(pcountFileStatus({ countedStatusCode: "2", notes: "IN FILE NOT IN DU" })).toBe("DU");
    expect(pcountFileStatus({ countedStatusCode: "1" })).toBe("");
    expect(pcountFileStatus({ countedStatusCode: "DU", notes: "IN FILE NOT IN STK" })).toBe("DU");
    expect(pcountFileStatus({ varianceDescription: "System STK; P-COUNT DU" })).toBe("DU");
    expect(uploadedPcountStatusText("VAR")).toBe("");
    expect(uploadedPcountStatusText("For Transfer")).toBe("FTR");
    expect(uploadedPcountStatusText("2")).toBe("");
  });

  it("reads the serial from a catalog-unknown surplus variance", () => {
    const description = uncataloguedSerialVarianceDescription("sn-new");
    expect(serialFromUncataloguedVariance(description)).toBe("sn-new");
    expect(serialFromUncataloguedVariance("Expected unit not scanned")).toBeNull();
    const withStatus = uncataloguedSerialVarianceDescription("sn-new", "For Transfer");
    expect(serialFromUncataloguedVariance(withStatus)).toBe("sn-new");
    expect(withStatus).toContain("P-COUNT: FTR");
  });
});
