import type {
  PulloutSapDocument,
  SapDocLine,
} from "@/features/logistics/lib/pullout-sap-document";
import {
  planPulloutDetailWrites,
  pulloutDetailUdfValues,
  type PulloutLineDetails,
} from "@/features/logistics/lib/pullout-sap-details";

function details(
  overrides: Partial<PulloutLineDetails> = {},
): PulloutLineDetails {
  return {
    reasonName: "Overstock",
    remarks: null,
    problemDescriptionNames: [],
    classificationNames: ["Good"],
    unitPackingConditionNames: ["Sealed"],
    accessoryCompletenessNames: ["Complete"],
    ...overrides,
  };
}

function row(overrides: Partial<SapDocLine> = {}): SapDocLine {
  return {
    lineNum: 0,
    udfs: {},
    pulloutRef: "PLT-1",
    baseType: null,
    baseEntry: null,
    branchCode: "",
    serialNos: [],
    ...overrides,
  };
}

function doc(
  lines: SapDocLine[],
  overrides: Partial<PulloutSapDocument> = {},
): PulloutSapDocument {
  return {
    type: "IT",
    docEntry: 10,
    docNum: 494405,
    docDate: null,
    cancelled: false,
    closed: false,
    lines,
    ...overrides,
  };
}

const good = pulloutDetailUdfValues(details());

describe("pulloutDetailUdfValues", () => {
  it("joins several picks and cuts text to SAP's 254 characters", () => {
    const values = pulloutDetailUdfValues(
      details({
        problemDescriptionNames: ["No power", "Cracked"],
        remarks: `  ${"x".repeat(300)} `,
      }),
    );
    expect(values.U_ISMS_PO_Problem).toBe("No power, Cracked");
    expect(values.U_ISMS_PO_Remarks).toHaveLength(254);
    expect(
      pulloutDetailUdfValues(details({ reasonName: null })).U_ISMS_PO_Reason,
    ).toBe("");
  });
});

describe("planPulloutDetailWrites", () => {
  const valuesBySerialNo = new Map([
    ["SN-1", good],
    ["SN-2", pulloutDetailUdfValues(details({ remarks: "Dent" }))],
  ]);

  it("writes rows of this pull-out whose UDFs differ, and skips ones already right", () => {
    const plan = planPulloutDetailWrites({
      pulloutNo: "plt-1",
      documents: [
        doc([
          row({ lineNum: 0, serialNos: ["sn-1"] }),
          row({
            lineNum: 1,
            serialNos: ["SN-2"],
            udfs: { ...valuesBySerialNo.get("SN-2") },
          }),
          row({ lineNum: 2, pulloutRef: "PLT-9", serialNos: ["SN-1"] }),
        ]),
      ],
      valuesBySerialNo,
    });
    expect(plan.notes).toEqual([]);
    expect(plan.writes).toHaveLength(1);
    expect(plan.writes[0].lines).toEqual([{ lineNum: 0, values: good }]);
  });

  it("skips cancelled documents and rows without a LineNum", () => {
    const plan = planPulloutDetailWrites({
      pulloutNo: "PLT-1",
      documents: [
        doc([row({ serialNos: ["SN-1"] })], { cancelled: true }),
        doc([row({ lineNum: null, serialNos: ["SN-1"] })]),
      ],
      valuesBySerialNo,
    });
    expect(plan).toEqual({ writes: [], notes: [] });
  });

  it("writes a multi-serial row only when every serial has the same details", () => {
    const same = planPulloutDetailWrites({
      pulloutNo: "PLT-1",
      documents: [doc([row({ serialNos: ["SN-1", "SN-3"] })])],
      valuesBySerialNo: new Map([...valuesBySerialNo, ["SN-3", good]]),
    });
    expect(same.writes[0].lines).toEqual([{ lineNum: 0, values: good }]);

    const mixed = planPulloutDetailWrites({
      pulloutNo: "PLT-1",
      documents: [doc([row({ lineNum: 4, serialNos: ["SN-1", "SN-2"] })])],
      valuesBySerialNo,
    });
    expect(mixed.writes).toEqual([]);
    expect(mixed.notes).toEqual([
      "IT: 494405 row 5 has 2 serials with different pull-out details, so they were not written to SAP. Put one serial per row.",
    ]);
  });
});
