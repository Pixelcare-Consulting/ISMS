/**
 * One-time cleanup: P-Counts completed before 0.122.4 tagged in-transit (DIT) units that were
 * not in the file as missing variances. On counts that are not closed yet, this removes those
 * variances and tags the lines DIT. Inventory status and stock are not changed.
 *
 * Previews by default and changes nothing. Safe to rerun.
 * Each removed variance is written to the audit log, with its investigation notes.
 *
 * Usage:
 *   pnpm run db:cleanup:dit-variances             (preview)
 *   pnpm run db:cleanup:dit-variances --apply     (make the changes)
 */
import { IN_TRANSIT_STATUS } from "../src/features/stock-audit/lib/in-transit-line";
import { createPrismaClient } from "../src/lib/database/create-prisma-client";
import {
  CLEANUP_SESSION_STATUSES,
  CLEANUP_VARIANCE_STATUSES,
  isOldInTransitVariance,
  sessionIsSettled,
} from "./in-transit-variances";

const TRANSACTION_TIMEOUT_MS = 60_000;

async function main() {
  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  const unknown = args.filter((arg) => arg !== "--apply");
  if (unknown.length > 0) throw new Error(`Unknown option: ${unknown.join(", ")}`);
  const apply = args.includes("--apply");

  const prisma = createPrismaClient();
  try {
    const sessions = await prisma.stockCountSession.findMany({
      where: {
        status: { in: [...CLEANUP_SESSION_STATUSES, "posting"] },
        variances: {
          some: { varianceType: "missing", status: { in: [...CLEANUP_VARIANCE_STATUSES] } },
        },
      },
      orderBy: [{ tenantId: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        tenantId: true,
        sessionNo: true,
        status: true,
        branchId: true,
        branch: { select: { name: true } },
        variances: {
          where: { varianceType: "missing", status: { in: [...CLEANUP_VARIANCE_STATUSES] } },
          select: {
            id: true,
            varianceType: true,
            status: true,
            description: true,
            investigationNotes: true,
            investigatedById: true,
            investigatedAt: true,
            line: {
              select: {
                id: true,
                notes: true,
                countedAt: true,
                countedStatusCode: true,
                systemStatusCodeId: true,
                serialNumber: { select: { serialNo: true } },
                branchInventory: {
                  select: { branchId: true, statusCode: { select: { code: true } } },
                },
              },
            },
          },
        },
      },
    });

    const ditCodes = await prisma.reasonStatusCode.findMany({
      where: { code: IN_TRANSIT_STATUS },
      select: { id: true },
    });
    const ditCodeIds = new Set(ditCodes.map((row) => row.id));

    let changedCounts = 0;
    let changedUnits = 0;
    let skippedCounts = 0;
    for (const session of sessions) {
      const targets = session.variances.filter((variance) =>
        isOldInTransitVariance({
          varianceType: variance.varianceType,
          line: variance.line && {
            notes: variance.line.notes,
            countedAt: variance.line.countedAt,
            countedStatusCode: variance.line.countedStatusCode,
            openedStatus: ditCodeIds.has(variance.line.systemStatusCodeId)
              ? IN_TRANSIT_STATUS
              : null,
            liveStatus:
              variance.line.branchInventory?.branchId === session.branchId
                ? variance.line.branchInventory.statusCode.code
                : null,
          },
        }),
      );
      if (targets.length === 0) continue;

      const serials = targets.map((variance) => variance.line?.serialNumber.serialNo ?? "");
      const label = `${session.sessionNo} | ${session.branch.name} | ${session.status} | ${targets.length} DIT`;
      if (session.status === "posting") {
        skippedCounts += 1;
        console.log(`SKIPPED (posting) ${label}: ${serials.join(", ")}`);
        continue;
      }
      if (!apply) {
        changedCounts += 1;
        changedUnits += targets.length;
        console.log(`${label}: ${serials.join(", ")}`);
        continue;
      }

      const removed = await prisma.$transaction(
        async (tx) => {
          // Lock the count, so it cannot be posted, recounted or closed halfway through.
          await tx.$queryRaw`SELECT "id" FROM "stock_count_sessions" WHERE "id" = ${session.id} FOR UPDATE`;
          const current = await tx.stockCountSession.findUniqueOrThrow({
            where: { id: session.id },
            select: { status: true },
          });
          if (current.status !== session.status) return 0;

          const stillOpen = await tx.stockVariance.findMany({
            where: {
              id: { in: targets.map((variance) => variance.id) },
              status: { in: [...CLEANUP_VARIANCE_STATUSES] },
            },
            select: { id: true },
          });
          const openIds = new Set(stillOpen.map((row) => row.id));
          const rows = targets.filter((variance) => openIds.has(variance.id));
          if (rows.length === 0) return 0;

          await tx.auditLog.createMany({
            data: rows.map((variance) => ({
              tenantId: session.tenantId,
              action: "stock_count.in_transit_variance_removed",
              entityType: "StockVariance",
              entityId: variance.id,
              metadata: {
                sessionId: session.id,
                sessionNo: session.sessionNo,
                serialNo: variance.line?.serialNumber.serialNo ?? null,
                previousStatus: variance.status,
                previousRemark: variance.line?.notes ?? null,
                description: variance.description,
                investigationNotes: variance.investigationNotes,
                investigatedById: variance.investigatedById,
                investigatedAt: variance.investigatedAt?.toISOString() ?? null,
                source: "cleanup-in-transit-variances",
              },
            })),
          });
          await tx.stockVariance.deleteMany({
            where: { id: { in: rows.map((variance) => variance.id) } },
          });
          await tx.stockCountLine.updateMany({
            where: { id: { in: rows.flatMap((variance) => (variance.line ? [variance.line.id] : [])) } },
            data: { status: "pending", notes: IN_TRANSIT_STATUS },
          });
          const remaining = await tx.stockVariance.findMany({
            where: { sessionId: session.id },
            select: { status: true },
          });
          if (sessionIsSettled(remaining.map((row) => row.status))) {
            await tx.stockCountSession.update({
              where: { id: session.id },
              data: { status: "counting_complete" },
            });
          }
          return rows.length;
        },
        { timeout: TRANSACTION_TIMEOUT_MS },
      );
      if (removed === 0) {
        skippedCounts += 1;
        console.log(`SKIPPED (changed while running) ${label}`);
        continue;
      }
      changedCounts += 1;
      changedUnits += removed;
      console.log(`DONE ${label}: ${serials.join(", ")}`);
    }

    console.log(
      `\n${apply ? "Changed" : "Would change"} ${changedUnits} unit(s) on ${changedCounts} count(s). ` +
        `Skipped ${skippedCounts} count(s).` +
        (apply ? "" : " Nothing was changed. Run again with --apply to make the changes."),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
