/**
 * One-time fix: before 0.122.7, P-Count "Post differences" changed units it did not find
 * from STK to MIS (Missing, P-Count). A P-Count must never change inventory, and MIS units
 * cannot be sold, returned or replaced. This puts every branch unit still at MIS back to STK.
 *
 * Only P-Count ever set MIS, always from STK, so STK is the status each unit had before.
 * Each restored unit gets a serial history row and an audit entry.
 *
 * Previews by default and changes nothing. Safe to rerun.
 *
 * Usage:
 *   pnpm run db:restore:pcount-missing            (preview)
 *   pnpm run db:restore:pcount-missing --apply    (make the changes)
 */
import { MISSING_INVENTORY_STATUS } from "../src/features/stock-audit/constants/stock-count-workflow";
import { createPrismaClient } from "../src/lib/database/create-prisma-client";

const TRANSACTION_TIMEOUT_MS = 60_000;

async function main() {
  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  const unknown = args.filter((arg) => arg !== "--apply");
  if (unknown.length > 0) throw new Error(`Unknown option: ${unknown.join(", ")}`);
  const apply = args.includes("--apply");

  const prisma = createPrismaClient();
  try {
    const misCodes = await prisma.reasonStatusCode.findMany({
      where: { code: MISSING_INVENTORY_STATUS, reasonStatus: { category: "inventory_system" } },
      select: { id: true, tenantId: true },
    });
    const stkCodes = await prisma.reasonStatusCode.findMany({
      where: { code: "STK", recordStatus: "active", reasonStatus: { category: "inventory_system" } },
      select: { id: true, tenantId: true },
    });
    const stkByTenant = new Map(stkCodes.map((row) => [row.tenantId, row.id]));

    let restored = 0;
    let skipped = 0;
    for (const mis of misCodes) {
      const stkId = stkByTenant.get(mis.tenantId);
      const rows = await prisma.branchInventory.findMany({
        where: { tenantId: mis.tenantId, statusCodeId: mis.id },
        select: {
          id: true,
          serialNumberId: true,
          branch: { select: { name: true } },
          serialNumber: { select: { serialNo: true } },
        },
        orderBy: { updatedAt: "asc" },
      });
      if (rows.length === 0) continue;
      if (!stkId) {
        skipped += rows.length;
        console.log(`SKIPPED tenant ${mis.tenantId}: no STK status code (${rows.length} unit(s))`);
        continue;
      }

      for (const row of rows) {
        const label = `${row.serialNumber.serialNo} | ${row.branch.name}`;
        if (!apply) {
          restored += 1;
          console.log(label);
          continue;
        }
        const changed = await prisma.$transaction(
          async (tx) => {
            const result = await tx.branchInventory.updateMany({
              where: { id: row.id, statusCodeId: mis.id },
              data: { statusCodeId: stkId, statusUpdatedAt: new Date() },
            });
            if (result.count === 0) return false;
            await tx.serialNumberHistory.create({
              data: {
                tenantId: mis.tenantId,
                serialNumberId: row.serialNumberId,
                txnType: "pcount",
                details: `Restored from ${MISSING_INVENTORY_STATUS} to STK at ${row.branch.name}: a P-Count no longer changes inventory status`,
                status: "STK",
              },
            });
            await tx.auditLog.create({
              data: {
                tenantId: mis.tenantId,
                action: "stock_count.missing_unit_restored",
                entityType: "SerialNumber",
                entityId: row.serialNumberId,
                metadata: {
                  serialNo: row.serialNumber.serialNo,
                  branchInventoryId: row.id,
                  previousStatus: MISSING_INVENTORY_STATUS,
                  newStatus: "STK",
                  source: "restore-pcount-missing-units",
                },
              },
            });
            return true;
          },
          { timeout: TRANSACTION_TIMEOUT_MS },
        );
        if (changed) {
          restored += 1;
          console.log(`DONE ${label}`);
        } else {
          skipped += 1;
          console.log(`SKIPPED (changed while running) ${label}`);
        }
      }
    }

    console.log(
      `\n${apply ? "Restored" : "Would restore"} ${restored} unit(s) from ${MISSING_INVENTORY_STATUS} to STK. Skipped ${skipped}.` +
        (apply ? "" : " Nothing was changed. Run again with --apply to make the changes."),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
