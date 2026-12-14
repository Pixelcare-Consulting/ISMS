import {
  resolveMonthlySirQuickTarget,
  type MonthlySirRow,
} from "@/app/(app)/inventory/monthly-sir/_components/monthly-sir-model";

function row(id: string, branchId: string, overrides: Partial<MonthlySirRow> = {}): MonthlySirRow {
  return {
    id,
    purpose: "Monthly count",
    status: "approved",
    reviewRemarks: null,
    createdAt: "2026-10-01T00:00:00.000Z",
    uploadedAt: null,
    branch: { id: branchId, name: `Branch ${branchId}`, sapCode: branchId.toUpperCase() },
    requestedBy: { name: "Ana", email: "ana@example.com" },
    stockCountSession: { id: `s-${id}`, sessionNo: `CNT-${id}`, status: "in_progress" },
    ...overrides,
  } as MonthlySirRow;
}

describe("resolveMonthlySirQuickTarget", () => {
  it("picks nothing on All branches, even when one in-progress count is on the page", () => {
    expect(resolveMonthlySirQuickTarget([row("r1", "b1")], "", null)).toBeNull();
    expect(
      resolveMonthlySirQuickTarget(
        [row("r1", "b1"), row("r2", "b2", { status: "for_approval" as MonthlySirRow["status"] })],
        "",
        null,
      ),
    ).toBeNull();
  });

  it("picks the only in-progress count of the chosen branch", () => {
    const target = row("r2", "b2");
    expect(resolveMonthlySirQuickTarget([row("r1", "b1"), target], "b2", null)).toBe(target);
  });

  it("leaves several in-progress counts for one branch unresolved", () => {
    expect(resolveMonthlySirQuickTarget([row("r1", "b1"), row("r2", "b1")], "b1", null)).toBeNull();
  });

  it("uses the request whose details are open", () => {
    const open = row("r9", "b9");
    expect(resolveMonthlySirQuickTarget([row("r1", "b1")], "", open)).toBe(open);
  });
});
