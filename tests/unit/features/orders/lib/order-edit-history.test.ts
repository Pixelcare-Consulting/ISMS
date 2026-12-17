import {
  orderEditLabel,
  orderEditsFromAudit,
  withOrderEdits,
  type OrderEditAuditRow,
} from "@/features/orders/lib/order-edit-history";

const PS = { name: "Pat Specialist", email: "ps@example.com" };
const TL = { name: "Tess Leader", email: "tl@example.com" };

function row(
  action: string,
  at: string,
  metadata: Record<string, unknown>,
  user: OrderEditAuditRow["user"] = TL,
): OrderEditAuditRow {
  return { action, createdAt: new Date(at), metadata, user };
}

describe("order edit history", () => {
  it("labels the edit that turned a Manual order Special, from older rows without fromType", () => {
    const edits = orderEditsFromAudit([
      row("order.created", "2026-12-10T01:00:00Z", { orderType: "manual" }, PS),
      row("order.updated", "2026-12-10T02:00:00Z", { orderType: "manual", from: "pending_sp" }),
      row("order.updated", "2026-12-10T03:00:00Z", { orderType: "special", from: "pending_sp" }),
    ]);

    expect(edits.map((edit) => [orderEditLabel(edit), edit.actorName, edit.status])).toEqual([
      ["Edited", "Tess Leader", "pending_sp"],
      ["Edited · Manual → Special", "Tess Leader", "pending_sp"],
    ]);
    expect(edits[1]?.at).toBe("2026-12-10T03:00:00.000Z");
  });

  it("prefers the stored fromType and sorts rows by time", () => {
    const edits = orderEditsFromAudit([
      row("order.updated", "2026-12-11T03:00:00Z", {
        orderType: "special",
        fromType: "manual",
        from: "pending_sp",
      }),
      row("order.created", "2026-12-11T01:00:00Z", { orderType: "special" }, PS),
    ]);

    expect(edits).toHaveLength(1);
    expect(orderEditLabel(edits[0]!)).toBe("Edited · Manual → Special");
  });

  it("leaves out draft edits and other actions, and falls back to the email", () => {
    const edits = orderEditsFromAudit([
      row("order.created", "2026-12-12T01:00:00Z", { orderType: "auto_replenish" }, PS),
      row("order.updated", "2026-12-12T02:00:00Z", { orderType: "auto_replenish", from: "draft" }),
      row("order.approved", "2026-12-12T03:00:00Z", { orderType: "auto_replenish" }),
      row(
        "order.updated",
        "2026-12-12T04:00:00Z",
        { orderType: "auto_replenish", from: "pending_tl" },
        { name: "  ", email: "sp@example.com" },
      ),
      row("order.updated", "2026-12-12T05:00:00Z", { orderType: "manual", from: "not-a-status" }),
    ]);

    expect(edits.map((edit) => [orderEditLabel(edit), edit.actorName, edit.status])).toEqual([
      ["Edited", "sp@example.com", "pending_tl"],
    ]);
  });

  it("merges edits into a record history in time order, Created first", () => {
    const items = withOrderEdits(
      [
        { id: "created", label: "Created", actor: "Pat Specialist", at: "2026-12-10T01:00:00.000Z" },
        { id: "approved-1", label: "Approved", actor: "Sam Planner", at: "2026-12-10T05:00:00.000Z" },
      ],
      [
        {
          id: "edit-1",
          at: "2026-12-10T03:00:00.000Z",
          actorName: "Tess Leader",
          status: "pending_sp",
          fromType: "manual",
          toType: "special",
        },
      ],
    );

    expect(items.map((item) => [item.label, item.actor])).toEqual([
      ["Created", "Pat Specialist"],
      ["Edited · Manual → Special", "Tess Leader"],
      ["Approved", "Sam Planner"],
    ]);
  });
});
