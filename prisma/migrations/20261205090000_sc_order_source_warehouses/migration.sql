-- Service-center orders pick their source warehouse from a list (client weekly 2026-12-05).
-- service_center_ordering_settings.warehouse_code stays, unused, for traceability.
CREATE TABLE "service_center_order_warehouses" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "warehouse_code" TEXT NOT NULL,
    "warehouse_name" TEXT,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_center_order_warehouses_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "service_center_order_warehouses_tenant_id_warehouse_code_key" ON "service_center_order_warehouses"("tenant_id", "warehouse_code");
CREATE INDEX "service_center_order_warehouses_tenant_id_idx" ON "service_center_order_warehouses"("tenant_id");
-- At most one primary warehouse per tenant.
CREATE UNIQUE INDEX "service_center_order_warehouses_one_primary" ON "service_center_order_warehouses"("tenant_id") WHERE "is_primary";

ALTER TABLE "service_center_order_warehouses" ADD CONSTRAINT "service_center_order_warehouses_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Source warehouses the client listed, with their SAP names. A code added later in
-- Settings reads its name from SAP.
-- The warehouse orders used until now stays the default.
INSERT INTO "service_center_order_warehouses"
    ("id", "tenant_id", "warehouse_code", "warehouse_name", "is_primary", "updated_at")
SELECT 'scow_' || s."tenant_id" || '_' || s."warehouse_code", s."tenant_id", s."warehouse_code", w."name", true, CURRENT_TIMESTAMP
  FROM "service_center_ordering_settings" s
  LEFT JOIN (VALUES
      ('FWH07CEB', 'FTI CEBU WAREHOUSE'),
      ('FWH08CLB', 'CLASS B WAREHOUSE'),
      ('FWH14P1F', 'PASIG 1ST FLR WAREHOUSE'),
      ('FWH26ILO', 'FTI ILOILO WAREHOUSE'),
      ('FWH30CDO', 'FTI CDO WAREHOUSE')
  ) AS w("code", "name") ON w."code" = s."warehouse_code"
 WHERE s."warehouse_code" IS NOT NULL
ON CONFLICT ("tenant_id", "warehouse_code") DO NOTHING;

INSERT INTO "service_center_order_warehouses"
    ("id", "tenant_id", "warehouse_code", "warehouse_name", "is_primary", "updated_at")
SELECT 'scow_' || c."tenant_id" || '_' || w."code", c."tenant_id", w."code", w."name", false, CURRENT_TIMESTAMP
  FROM (SELECT DISTINCT "tenant_id" FROM "sap_service_layer_configs") c
 CROSS JOIN (VALUES
      ('FWH07CEB', 'FTI CEBU WAREHOUSE'),
      ('FWH08CLB', 'CLASS B WAREHOUSE'),
      ('FWH14P1F', 'PASIG 1ST FLR WAREHOUSE'),
      ('FWH26ILO', 'FTI ILOILO WAREHOUSE'),
      ('FWH30CDO', 'FTI CDO WAREHOUSE')
  ) AS w("code", "name")
ON CONFLICT ("tenant_id", "warehouse_code") DO NOTHING;

-- A tenant that had no warehouse set gets the one agreed on 2026-10-30 as its default.
UPDATE "service_center_order_warehouses" w
   SET "is_primary" = true, "updated_at" = CURRENT_TIMESTAMP
 WHERE w."warehouse_code" = 'FWH14P1F'
   AND NOT EXISTS (
       SELECT 1 FROM "service_center_order_warehouses" p
        WHERE p."tenant_id" = w."tenant_id" AND p."is_primary"
   );
