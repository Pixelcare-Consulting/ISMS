-- Source warehouse Supply Planning picks at approval. Null follows the branch's
-- primary warehouse, then the main warehouse.
ALTER TABLE "branch_orders" ADD COLUMN IF NOT EXISTS "source_warehouse_id" TEXT;

CREATE INDEX IF NOT EXISTS "branch_orders_source_warehouse_id_idx" ON "branch_orders"("source_warehouse_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'branch_orders_source_warehouse_id_fkey'
  ) THEN
    ALTER TABLE "branch_orders"
      ADD CONSTRAINT "branch_orders_source_warehouse_id_fkey"
      FOREIGN KEY ("source_warehouse_id") REFERENCES "warehouses"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
