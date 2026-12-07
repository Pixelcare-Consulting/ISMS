jest.mock("@/lib/database/client", () => ({
  prisma: { sapServiceLayerConfig: { findMany: jest.fn() } },
}));
jest.mock("@/lib/shared/logger", () => ({ logger: { error: jest.fn() } }));
jest.mock("@/features/sap/services/sap-scheduled-check.service", () => ({ runDueSapScheduledChecks: jest.fn() }));

import { GET } from "@/app/api/cron/sap-schedule/route";
import { runDueSapScheduledChecks } from "@/features/sap/services/sap-scheduled-check.service";
import { prisma } from "@/lib/database/client";

const findConfigs = prisma.sapServiceLayerConfig.findMany as jest.Mock;
const runDue = runDueSapScheduledChecks as jest.MockedFunction<typeof runDueSapScheduledChecks>;

function call(authorization?: string) {
  return GET(
    new Request("http://app:3000/api/cron/sap-schedule", {
      headers: authorization ? { authorization } : {},
    }),
  );
}

describe("GET /api/cron/sap-schedule", () => {
  const original = process.env.CRON_SECRET;
  afterEach(() => {
    process.env.CRON_SECRET = original;
    jest.clearAllMocks();
  });

  it("stays closed without CRON_SECRET or with a wrong one", async () => {
    delete process.env.CRON_SECRET;
    expect((await call("Bearer anything")).status).toBe(401);
    process.env.CRON_SECRET = "s3cret";
    expect((await call("Bearer wrong")).status).toBe(401);
    expect(findConfigs).not.toHaveBeenCalled();
  });

  it("runs each SAP-enabled tenant, lists only tenants where something ran, isolates a failing one", async () => {
    process.env.CRON_SECRET = "s3cret";
    findConfigs.mockResolvedValue([{ tenantId: "t1" }, { tenantId: "t2" }, { tenantId: "t3" }]);
    runDue
      .mockResolvedValueOnce([
        { job: "DELIVERY", ran: false, skipped: "not_due" },
        { job: "PULLOUT", ran: false, skipped: "not_due" },
      ])
      .mockResolvedValueOnce([{ job: "DELIVERY", ran: true, status: "SUCCESS", summary: "ok" }])
      .mockRejectedValueOnce(new Error("db down"));

    const response = await call("Bearer s3cret");
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.tenants).toEqual([
      { tenantId: "t2", jobs: [{ job: "DELIVERY", ran: true, status: "SUCCESS", summary: "ok" }] },
      { tenantId: "t3", error: "db down" },
    ]);
    // One tick time for every tenant, so "due" is judged the same way for all.
    const [, firstNow] = runDue.mock.calls[0]!;
    expect(runDue.mock.calls.every(([, now]) => now === firstNow)).toBe(true);
  });
});
