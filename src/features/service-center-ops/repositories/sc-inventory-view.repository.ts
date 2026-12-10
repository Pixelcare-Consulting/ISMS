import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/database/client";
import {
  resolvePagination,
  toPaginatedResult,
  type PaginationInput,
} from "@/lib/shared/pagination";
import { dateRangeBounds, type DateRangeFilter } from "@/utils/date-range-filter";
import { SC_INVENTORY_HIDDEN_STATUS_CODES } from "@/features/service-center-ops/lib/sc-inventory-overview";

/**
 * Read-only queries behind Service Center Inventory. `serviceCenterIds` is the caller's
 * scope (null = every center in the tenant); a center filter only narrows it.
 */

type AggregateRaw = {
  service_center_id: string;
  center_name: string;
  center_sap_code: string;
  model_id: string;
  sku_code: string;
  model_name: string;
  srp: Prisma.Decimal | null;
  series_name: string | null;
  status_code: string;
  qty: bigint | number;
};

export interface ScInventoryUnitFilters {
  statusCodeId?: string;
  skuCode?: string;
  serviceCenterLocationId?: string;
  seriesId?: string;
  /** Serial, SKU or model name. */
  q?: string;
  /** The date Aging counts from: the DR date, else when the unit was placed. */
  drDate?: DateRangeFilter;
}

function scopeIds(serviceCenterIds: string[] | null, serviceCenterId?: string): string[] | null {
  if (!serviceCenterId) return serviceCenterIds;
  if (serviceCenterIds && !serviceCenterIds.includes(serviceCenterId)) return [];
  return [serviceCenterId];
}

/**
 * A unit sent on an SC pull-out (`sci` = service_center_inventories). Sending ends the
 * pull-out with the unit still DIT on its SC row, and Check SAP turns it PO once SAP shows it,
 * so Service Center Inventory leaves both out, as Branch Inventory does with `sentOnPulloutSql`.
 * A row changed after the send (a later delivery of the same serial, say) is not the sent unit
 * any more and shows again.
 */
function scSentOnPulloutSql(): Prisma.Sql {
  return Prisma.sql`(EXISTS (
    SELECT 1
    FROM reason_status_codes pulled
    WHERE pulled.id = sci.status_code_id
      AND pulled.code = 'PO'
  ) OR EXISTS (
    SELECT 1
    FROM service_center_pullout_details scpd
    INNER JOIN service_center_pullouts scp ON scp.id = scpd.pullout_id
    INNER JOIN reason_status_codes psc ON psc.id = scp.status_code_id
    INNER JOIN reason_status_codes isc ON isc.id = sci.status_code_id
    WHERE scpd.serial_number_id = sci.serial_number_id
      AND scp.tenant_id = sci.tenant_id
      AND scp.service_center_id = sci.service_center_id
      AND psc.code = 'in_transit'
      AND isc.code = 'DIT'
      AND scpd.redelivery_delivery_id IS NULL
      AND sci.updated_at <= scp.updated_at
  ))`;
}

/**
 * Conditions keeping the units (`sci`) whose Aging date falls in the range: the DR date of
 * the latest delivery line, else when the unit was placed. Shared by the cards and the table.
 */
function scDrDateConditions(range: DateRangeFilter | undefined): Prisma.Sql[] {
  const bounds = dateRangeBounds(range);
  if (!bounds) return [];
  const anchor = Prisma.sql`COALESCE((
    SELECT d.sap_doc_date
    FROM service_center_delivery_lines l
    INNER JOIN service_center_deliveries d ON d.id = l.delivery_id
    WHERE l.serial_number_id = sci.serial_number_id
      AND d.service_center_id = sci.service_center_id
    ORDER BY l.created_at DESC
    LIMIT 1
  ), sci.created_at)`;
  return [
    ...(bounds.gte ? [Prisma.sql`${anchor} >= ${bounds.gte}`] : []),
    ...(bounds.lte ? [Prisma.sql`${anchor} <= ${bounds.lte}`] : []),
  ];
}

/** Ids of the units in the date range, for Prisma-built queries. Null means no date filter. */
async function findScIdsByDrDate(
  tenantId: string,
  serviceCenterIds: readonly string[],
  range: DateRangeFilter | undefined,
) {
  const dateConditions = scDrDateConditions(range);
  if (dateConditions.length === 0) return null;
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT sci.id
    FROM service_center_inventories sci
    WHERE sci.tenant_id = ${tenantId}
      AND sci.service_center_id IN (${Prisma.join([...serviceCenterIds])})
      AND ${Prisma.join(dateConditions, " AND ")}
  `;
  return rows.map((row) => row.id);
}

/** SC inventory ids of the units sent on a pull-out, for Prisma-built queries. */
async function findScSentOnPulloutIds(tenantId: string, serviceCenterIds: readonly string[]) {
  if (serviceCenterIds.length === 0) return [];
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT sci.id
    FROM service_center_inventories sci
    WHERE sci.tenant_id = ${tenantId}
      AND sci.service_center_id IN (${Prisma.join([...serviceCenterIds])})
      AND ${scSentOnPulloutSql()}
  `;
  return rows.map((row) => row.id);
}

export const scInventoryViewRepository = {
  /** Units per center × model × status, sold statuses left out. */
  async aggregate(
    tenantId: string,
    serviceCenterIds: string[] | null,
    filters: { serviceCenterId?: string; seriesId?: string; drDate?: DateRangeFilter } = {},
  ) {
    const ids = scopeIds(serviceCenterIds, filters.serviceCenterId);
    if (ids && ids.length === 0) return [];

    const conditions: Prisma.Sql[] = [
      Prisma.sql`sci.tenant_id = ${tenantId}`,
      Prisma.sql`rsc.code NOT IN (${Prisma.join([...SC_INVENTORY_HIDDEN_STATUS_CODES])})`,
      Prisma.sql`NOT ${scSentOnPulloutSql()}`,
      ...scDrDateConditions(filters.drDate),
    ];
    if (ids) conditions.push(Prisma.sql`sci.service_center_id IN (${Prisma.join(ids)})`);
    if (filters.seriesId) conditions.push(Prisma.sql`pm.series_id = ${filters.seriesId}`);

    const rows = await prisma.$queryRaw<AggregateRaw[]>`
      SELECT
        sc.id AS service_center_id,
        sc.name AS center_name,
        sc.sap_code AS center_sap_code,
        pm.id AS model_id,
        pm.sku_code,
        pm.name AS model_name,
        pm.srp,
        s.name AS series_name,
        rsc.code AS status_code,
        COUNT(*) AS qty
      FROM service_center_inventories sci
      INNER JOIN service_centers sc ON sc.id = sci.service_center_id
      INNER JOIN serial_numbers sn ON sn.id = sci.serial_number_id
      INNER JOIN product_models pm ON pm.id = sn.model_id
      INNER JOIN reason_status_codes rsc ON rsc.id = sci.status_code_id
      LEFT JOIN series s ON s.id = pm.series_id
      WHERE ${Prisma.join(conditions, " AND ")}
      GROUP BY sc.id, sc.name, sc.sap_code, pm.id, pm.sku_code, pm.name, pm.srp, s.name, rsc.code
    `;

    return rows.map((row) => ({
      serviceCenterId: row.service_center_id,
      centerName: row.center_name,
      centerSapCode: row.center_sap_code,
      modelId: row.model_id,
      skuCode: row.sku_code,
      modelName: row.model_name,
      srp: row.srp === null ? null : Number(row.srp),
      seriesName: row.series_name,
      statusCode: row.status_code,
      qty: Number(row.qty),
    }));
  },

  /** One center's units, newest change first, with the DR that brought each one. */
  async listUnits(
    tenantId: string,
    serviceCenterIds: string[] | null,
    serviceCenterId: string,
    pagination: PaginationInput,
    filters: ScInventoryUnitFilters = {},
  ) {
    const { page, limit, skip, take } = resolvePagination(pagination);
    const ids = scopeIds(serviceCenterIds, serviceCenterId);
    if (!ids || ids.length === 0) return toPaginatedResult([], 0, page, limit);

    const q = filters.q?.trim();
    const [sentIds, datedIds] = await Promise.all([
      findScSentOnPulloutIds(tenantId, ids),
      findScIdsByDrDate(tenantId, ids, filters.drDate),
    ]);
    const where: Prisma.ServiceCenterInventoryWhereInput = {
      tenantId,
      serviceCenterId: { in: ids },
      id: { notIn: sentIds, ...(datedIds ? { in: datedIds } : {}) },
      statusCode: { code: { notIn: [...SC_INVENTORY_HIDDEN_STATUS_CODES] } },
      ...(filters.statusCodeId ? { statusCodeId: filters.statusCodeId } : {}),
      ...(filters.serviceCenterLocationId ? { serviceCenterLocationId: filters.serviceCenterLocationId } : {}),
      serialNumber: {
        model: {
          ...(filters.skuCode ? { skuCode: filters.skuCode } : {}),
          ...(filters.seriesId ? { seriesId: filters.seriesId } : {}),
        },
        ...(q
          ? {
              OR: [
                { serialNo: { contains: q, mode: "insensitive" } },
                { model: { skuCode: { contains: q, mode: "insensitive" } } },
                { model: { name: { contains: q, mode: "insensitive" } } },
              ],
            }
          : {}),
      },
    };

    const [total, items] = await Promise.all([
      prisma.serviceCenterInventory.count({ where }),
      prisma.serviceCenterInventory.findMany({
        where,
        select: {
          id: true,
          createdAt: true,
          updatedAt: true,
          statusCode: { select: { id: true, code: true, name: true, color: true } },
          serviceCenter: { select: { id: true, name: true, sapCode: true } },
          serviceCenterLocation: { select: { id: true, name: true, code: true } },
          serialNumber: {
            select: {
              id: true,
              serialNo: true,
              model: { select: { skuCode: true, name: true, series: { select: { name: true } } } },
              serviceCenterDeliveryLines: {
                where: { delivery: { serviceCenterId: { in: ids } } },
                orderBy: { createdAt: "desc" },
                take: 1,
                select: {
                  acceptedAt: true,
                  delivery: { select: { deliveryNo: true, sapDocNo: true, sapDocDate: true } },
                },
              },
            },
          },
        },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        skip,
        take,
      }),
    ]);

    return toPaginatedResult(items, total, page, limit);
  },
};
