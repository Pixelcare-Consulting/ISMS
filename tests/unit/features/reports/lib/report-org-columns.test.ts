jest.mock("@/lib/database/client", () => ({ prisma: {} }));

import {
  DII_ORG_COLUMN_HEADERS,
  REPORT_ORG_COLUMN_HEADERS,
} from "@/features/reports/constants/report-headers";
import {
  emptyReportOrgColumns,
  groupBranchAssignees,
  reportOrgCells,
  reportOrgHeaders,
  REPORT_ORG_NAME_SEPARATOR,
} from "@/features/reports/lib/report-org-columns";

describe("groupBranchAssignees", () => {
  it("joins several people on one role with a comma, in name order", () => {
    const roles = groupBranchAssignees([
      { userId: "u2", name: "Bea Cruz", roleSlugs: ["ae"] },
      { userId: "u1", name: "Ana Reyes", roleSlugs: ["AE"] },
    ]);

    expect(roles.ae).toBe(["Ana Reyes", "Bea Cruz"].join(REPORT_ORG_NAME_SEPARATOR));
    expect(roles.tl).toBe("");
    expect(roles.spa).toBe("");
    expect(roles.asm).toBe("");
  });

  it("lists one person once even when the branch assignment is repeated", () => {
    const roles = groupBranchAssignees([
      { userId: "u1", name: "Ana Reyes", roleSlugs: ["tl"] },
      { userId: "u1", name: "Ana Reyes", roleSlugs: ["tl", "spa"] },
    ]);

    expect(roles.tl).toBe("Ana Reyes");
    expect(roles.spa).toBe("Ana Reyes");
  });

  it("leaves ASM blank unless a user on the branch has role slug asm", () => {
    const withoutAsm = groupBranchAssignees([
      { userId: "u1", name: "Ana Reyes", roleSlugs: ["ae", "area-manager"] },
    ]);
    expect(withoutAsm.asm).toBe("");
    expect(withoutAsm.ae).toBe("Ana Reyes");

    const withAsm = groupBranchAssignees([
      { userId: "u1", name: "Ana Reyes", roleSlugs: ["ae"] },
      { userId: "u2", name: "Carlo Santos", roleSlugs: ["asm"] },
    ]);
    expect(withAsm.asm).toBe("Carlo Santos");
    expect(withAsm.ae).toBe("Ana Reyes");
  });

  it("puts a person who holds both ae and asm in both columns", () => {
    const roles = groupBranchAssignees([
      { userId: "u1", name: "Ana Reyes", roleSlugs: ["ae", "asm"] },
    ]);

    expect(roles.ae).toBe("Ana Reyes");
    expect(roles.asm).toBe("Ana Reyes");
  });
});

describe("report org header order", () => {
  const columns = {
    ...emptyReportOrgColumns(),
    dealerType: "Modern Trade",
    modeOfPayment: "CONCESS",
    area: "Vismin",
    dealerArea: "NCR",
    branchArea: "NCR",
    region: "Davao",
    province: "Davao del Sur",
    branchStatus: "Active",
    asm: "Carlo Santos",
    ae: "Ana Reyes",
    tl: "Bea Cruz",
    spa: "Dan Lim",
  };

  it("keeps BRANCH STAUS and includes ASM on the default sheets", () => {
    expect(reportOrgHeaders("default")).toEqual(REPORT_ORG_COLUMN_HEADERS);
    expect(REPORT_ORG_COLUMN_HEADERS.at(-1)).toBe("BRANCH STAUS");
    expect(reportOrgCells(columns, "default")).toEqual([
      "Modern Trade",
      "CONCESS",
      "Vismin",
      "NCR",
      "NCR",
      "Davao",
      "Davao del Sur",
      "Carlo Santos",
      "Ana Reyes",
      "Bea Cruz",
      "Dan Lim",
      "Active",
    ]);
  });

  it("drops ASM and spells BRANCH STATUS for DII", () => {
    expect(reportOrgHeaders("dii")).toEqual(DII_ORG_COLUMN_HEADERS);
    expect(DII_ORG_COLUMN_HEADERS).not.toContain("ASM");
    expect(DII_ORG_COLUMN_HEADERS.at(-1)).toBe("BRANCH STATUS");
    expect(reportOrgCells(columns, "dii")).toEqual([
      "Modern Trade",
      "CONCESS",
      "Vismin",
      "NCR",
      "NCR",
      "Davao",
      "Davao del Sur",
      "Ana Reyes",
      "Bea Cruz",
      "Dan Lim",
      "Active",
    ]);
  });
});
