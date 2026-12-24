/**
 * One-time cleanup: P-Counts completed before 0.123.2 opened variances for reserved (RSV) units,
 * and missing variances for sold or pulled-out units (SLD, OFS, FPO, PO). On counts that are not
 * closed yet, this removes those variances, tags the RSV lines, and takes the sold and pulled-out
 * lines off the count. Inventory status and stock are not changed.
 *
 * Previews by default and changes nothing. Safe to rerun.
 * Each removed variance is written to the audit log, with its line and investigation notes.
 *
 * Usage:
 *   pnpm run db:cleanup:rsv-sold-variances             (preview)
 *   pnpm run db:cleanup:rsv-sold-variances --apply     (make the changes)
 */
import { RESERVED_STATUS } from "../src/features/stock-audit/lib/reserved-line";
import { createPrismaClient } from "../src/lib/database/create-prisma-client";
import {
  CLEANUP_SESSION_STATUSES,
  CLEANUP_VARIANCE_STATUSES,
  sessionIsSettled,
} from "./in-transit-variances";
import { setAsideAction } from "./set-aside-variances";

const TRANSACTION_TIMEOUT_MS = 60_000;

/** Reported, never changed: someone is counting, or the count is being posted right now. */
const SKIPPED_SESSION_STATUSES = ["in_progress", "posting"] as const;

async function main() {
  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  const unknown = args.filter((arg) => arg !== "--apply");
  if (unknown.length > 0) throw new Error(`Unknown option: ${unknown.join(", ")}`);
  const apply = args.includes("--apply");

  const prisma = createPrismaClient();
  try {
    const varianceWhere = {
      varianceType: { in: ["missing", "status_mismatch"] },
      status: { in: [...CLEANUP_VARIANCE_STATUSES] },
    };
    const sessions = await prisma.stockCountSession.findMany({
      where: {
        status: { in: [...CLEANUP_SESSION_STATUSES, ...SKIPPED_SESSION_STATUSES] },
        variances: { some: varianceWhere },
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
          where: varianceWhere,
          orderBy: { createdAt: "asc" },
          include: {
            line: {
              include: {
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

    const openedIds = [
      ...new Set(
        sessions.flatMap((session) =>
          session.variances.flatMap(({ line }) => (line ? [line.systemStatusCodeId] : [])),
        ),
      ),
    ];
    const openedCodes = new Map(
      (
        await prisma.reasonStatusCode.findMany({
          where: { id: { in: openedIds } },
          select: { id: true, code: true },
        })
      ).map((row) => [row.id, row.code]),
    );

    let changedCounts = 0;
    let changedUnits = 0;
    let skippedCounts = 0;
    for (const session of sessions) {
      const targets = session.variances.flatMap((variance) => {
        const { line } = variance;
        if (!line) return [];
        const action = setAsideAction({
          varianceType: variance.varianceType,
          description: variance.description,
          line: {
            notes: line.notes,
            countedAt: line.countedAt,
            countedStatusCode: line.countedStatusCode,
            openedStatus: openedCodes.get(line.systemStatusCodeId) ?? null,
            liveStatus:
              line.branchInventory?.branchId === session.branchId
                ? line.branchInventory.statusCode.code
                : null,
          },
        });
        return action ? [{ variance, line, action }] : [];
      });
      if (targets.length === 0) continue;

      const reserveCount = targets.filter((target) => target.action === "reserve").length;
      const label =
        `${session.sessionNo} | ${session.branch.name} | ${session.status} | ` +
        `${reserveCount} to RSV, ${targets.length - reserveCount} off the count`;
      const details = targets
        .map(({ variance, line, action }) => {
          const was = line.notes?.trim() || variance.varianceType;
          const next = action === "reserve" ? "RSV" : "off the count";
          return `\n    ${line.serialNumber.serialNo}: ${was} -> ${next}`;
        })
        .join("");
      if (SKIPPED_SESSION_STATUSES.some((status) => status === session.status)) {
        skippedCounts += 1;
        console.log(`SKIPPED (${session.status}) ${label}${details}`);
        continue;
      }
      if (!apply) {
        changedCounts += 1;
        changedUnits += targets.length;
        console.log(`${label}${details}`);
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
              id: { in: targets.map(({ variance }) => variance.id) },
              status: { in: [...CLEANUP_VARIANCE_STATUSES] },
            },
            select: { id: true },
          });
          const openIds = new Set(stillOpen.map((row) => row.id));
          const rows = targets.filter(({ variance }) => openIds.has(variance.id));
          if (rows.length === 0) return 0;

          await tx.auditLog.createMany({
            data: rows.map(({ variance, line, action }) => ({
              tenantId: session.tenantId,
              action: "stock_count.set_aside_variance_removed",
              entityType: "StockVariance",
              entityId: variance.id,
              metadata: {
                sessionId: session.id,
                sessionNo: session.sessionNo,
                result: action === "reserve" ? "tagged_rsv" : "line_removed",
                serialNo: line.serialNumber.serialNo,
                varianceType: variance.varianceType,
                previousStatus: variance.status,
                description: variance.description,
                investigationNotes: variance.investigationNotes,
                investigatedById: variance.investigatedById,
                investigatedAt: variance.investigatedAt?.toISOString() ?? null,
                line: {
                  id: line.id,
                  branchInventoryId: line.branchInventoryId,
                  serialNumberId: line.serialNumberId,
                  modelId: line.modelId,
                  systemStatusCodeId: line.systemStatusCodeId,
                  expectedInCount: line.expectedInCount,
                  status: line.status,
                  notes: line.notes,
                  countedStatusCode: line.countedStatusCode,
                  recountedFromRemark: line.recountedFromRemark,
                  recountedFromStatus: line.recountedFromStatus,
                },
                source: "cleanup-set-aside-variances",
              },
            })),
          });
          await tx.stockVariance.deleteMany({
            where: { id: { in: rows.map(({ variance }) => variance.id) } },
          });
          const reserved = rows.filter((row) => row.action === "reserve");
          const isCounted = (row: (typeof rows)[number]) =>
            row.variance.varianceType === "status_mismatch";
          await tx.stockCountLine.updateMany({
            where: { id: { in: reserved.filter(isCounted).map(({ line }) => line.id) } },
            data: { status: "counted", notes: RESERVED_STATUS },
          });
          await tx.stockCountLine.updateMany({
            where: { id: { in: reserved.filter((row) => !isCounted(row)).map(({ line }) => line.id) } },
            data: { status: "pending", notes: RESERVED_STATUS },
          });
          await tx.stockCountLine.deleteMany({
            where: {
              id: { in: rows.filter((row) => row.action === "exclude").map(({ line }) => line.id) },
            },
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
      console.log(`DONE ${label}${details}`);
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
