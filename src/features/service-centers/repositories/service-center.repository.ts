import { prisma } from "@/lib/database/client";
import {
  createInChunks,
  markSapSeen,
  unseenSince,
  updateEach,
  type SapWriteFailure,
} from "@/features/sap/services/sap-sync-writer";
import type { SapSyncApplyResult } from "@/features/sap/types/sap-sync-entity";
import { Prisma, type BranchStatus } from "@/lib/database/generated/prisma/client";
import { duplicateLocationCodeMessage, sameLocationCode } from "@/utils/location-code";

export const serviceCenterRepository = {
  listByTenant(tenantId: string) {
    return prisma.serviceCenter.findMany({
      where: { tenantId, deletedAt: null },
      include: {
        area: { select: { id: true, name: true, code: true } },
        locations: { orderBy: { code: "asc" } },
      },
      orderBy: { name: "asc" },
    });
  },

  create(
    tenantId: string,
    data: {
      sapCode: string;
      name: string;
      status?: BranchStatus;
      areaId?: string | null;
    },
  ) {
    return prisma.serviceCenter.create({
      data: {
        tenantId,
        sapCode: data.sapCode,
        name: data.name,
        status: data.status ?? "active",
        areaId: data.areaId ?? null,
      },
    });
  },

  /**
   * Adds a location to a service center of this tenant. Codes are unique per center,
   * ignoring case and spaces (see `sameLocationCode`). Throws with a user-facing message.
   */
  async addLocation(
    tenantId: string,
    serviceCenterId: string,
    data: {
      code: string;
      name: string;
      areaId?: string | null;
      dealerAreaId?: string | null;
      regionId?: string | null;
      provinceId?: string | null;
      branchAreaId?: string | null;
    },
  ) {
    const center = await prisma.serviceCenter.findFirst({
      where: { id: serviceCenterId, tenantId, deletedAt: null },
      select: { locations: { select: { code: true } } },
    });
    if (!center) throw new Error("Service center not found");
    if (center.locations.some((location) => sameLocationCode(location.code, data.code))) {
      throw new Error(duplicateLocationCodeMessage(data.code, "service center"));
    }
    return prisma.serviceCenterLocation.create({
      data: {
        serviceCenterId,
        code: data.code.trim(),
        name: data.name.trim(),
        areaId: data.areaId ?? null,
        dealerAreaId: data.dealerAreaId ?? null,
        regionId: data.regionId ?? null,
        provinceId: data.provinceId ?? null,
        branchAreaId: data.branchAreaId ?? null,
      },
      select: { id: true, code: true, name: true, isDefault: true },
    });
  },

  /**
   * Moves the service center's one default to this location.
   * `isDefault: false` clears it and leaves the center with none.
   */
  async setDefaultLocation(
    tenantId: string,
    serviceCenterId: string,
    locationId: string,
    isDefault: boolean,
  ) {
    const location = await prisma.serviceCenterLocation.findFirst({
      where: {
        id: locationId,
        serviceCenterId,
        serviceCenter: { tenantId, deletedAt: null },
      },
      select: { id: true, isDefault: true },
    });
    if (!location) throw new Error("Location not found");
    if (location.isDefault === isDefault) return;

    try {
      await prisma.$transaction(async (tx) => {
        await tx.serviceCenterLocation.updateMany({
          where: { serviceCenterId, isDefault: true },
          data: { isDefault: false },
        });
        if (!isDefault) return;
        const { count } = await tx.serviceCenterLocation.updateMany({
          where: { id: locationId, serviceCenterId },
          data: { isDefault: true },
        });
        if (count !== 1) throw new Error("Location not found");
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new Error("The default location just changed. Reload and try again.");
      }
      throw error;
    }
  },

  /**
   * Deletes an empty location of this tenant's service center. Units at a location are
   * removed with it by the FK cascade, which silently loses stock (and strands open Service
   * Returns whose Reserve ODRF unit waits there), so a location holding any unit is refused.
   * The row lock makes a placement at the same moment wait, so it cannot slip past the check.
   */
  async deleteLocation(tenantId: string, id: string) {
    return prisma.$transaction(async (tx) => {
      const location = await tx.serviceCenterLocation.findFirst({
        where: { id, serviceCenter: { tenantId } },
        select: { id: true, code: true, serviceCenterId: true, serviceCenter: { select: { sapCode: true } } },
      });
      if (!location) throw new Error("Location not found");
      await tx.$queryRaw`SELECT id FROM service_center_locations WHERE id = ${location.id} FOR UPDATE`;
      const units = await tx.serviceCenterInventory.count({ where: { serviceCenterLocationId: location.id } });
      if (units > 0) {
        throw new Error(
          `${location.code} still has ${units} ${units === 1 ? "unit" : "units"}. Move or pull them out before deleting the location.`,
        );
      }
      await tx.serviceCenterLocation.delete({ where: { id: location.id } });
      return { code: location.code, serviceCenterId: location.serviceCenterId, serviceCenterSapCode: location.serviceCenter.sapCode };
    });
  },

  /**
   * Apply one page of a SAP cost-centre sync, matched on `sapCode`.
   *
   * The fetch only returns active dimension-5 centres, so a soft-deleted match is one SAP
   * has brought back: it is restored and set `active`. A live centre's status stays
   * ISMS-managed and is never touched.
   */
  async applySapSyncPage(
    tenantId: string,
    records: { sapCode: string; name: string }[],
  ): Promise<SapSyncApplyResult> {
    // Paged by WarehouseCode, so a repeat within a page would be a SAP anomaly; first wins.
    const rows = [...new Map(records.map((row) => [row.sapCode, row])).values()];

    const existing = await prisma.serviceCenter.findMany({
      where: { tenantId, sapCode: { in: rows.map((row) => row.sapCode) } },
      select: { id: true, sapCode: true, name: true, deletedAt: true },
    });
    const bySapCode = new Map(existing.map((centre) => [centre.sapCode, centre]));

    const failures: SapWriteFailure[] = [];
    const toCreate: { sapCode: string; name: string }[] = [];
    const toUpdate: { id: string; sapCode: string; name: string; restore: boolean }[] = [];
    let unchanged = 0;

    for (const row of rows) {
      const match = bySapCode.get(row.sapCode);
      if (!match) {
        toCreate.push(row);
        continue;
      }
      const restore = match.deletedAt !== null;
      if (match.name === row.name && !restore) {
        unchanged += 1;
        continue;
      }
      toUpdate.push({ id: match.id, ...row, restore });
    }

    const inserted = await createInChunks(toCreate, {
      createMany: async (chunk) => {
        const result = await prisma.serviceCenter.createMany({
          data: chunk.map((row) => ({ tenantId, ...row })),
        });
        return result.count;
      },
      createOne: async (row) => {
        await prisma.serviceCenter.create({ data: { tenantId, ...row } });
      },
      describe: (row) => row.sapCode,
    });

    // Name only for a live centre: status is ISMS-managed, so a sync never revives a
    // centre an admin deactivated. Only a restore resets it.
    const changed = await updateEach(toUpdate, {
      updateOne: async (row) => {
        await prisma.serviceCenter.update({
          where: { id: row.id, tenantId },
          data: row.restore
            ? { name: row.name, deletedAt: null, status: "active" }
            : { name: row.name },
        });
      },
      describe: (row) => row.sapCode,
    });

    return {
      created: inserted.created,
      updated: changed.updated,
      unchanged,
      failures: [...failures, ...inserted.failures, ...changed.failures],
    };
  },

  markSapSyncSeen(tenantId: string, sapCodes: string[], passMark: Date) {
    return markSapSeen("service_centers", tenantId, sapCodes, passMark);
  },

  /**
   * Soft-delete (and deactivate) centres a completed pass no longer found — deleted in
   * SAP, made inactive, or moved off dimension 5.
   */
  async retireUnseenSapServiceCenters(tenantId: string, passMark: Date): Promise<number> {
    const { count } = await prisma.serviceCenter.updateMany({
      where: { tenantId, ...unseenSince(passMark) },
      data: { deletedAt: new Date(), status: "inactive" },
    });
    return count;
  },
};
