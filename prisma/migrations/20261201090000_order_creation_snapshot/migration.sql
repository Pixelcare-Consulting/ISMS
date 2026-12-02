-- Orders keep a copy of each line's stock, sales, price, suggestion and quota figures as they
-- were when the line joined the order, for the read-only review layout in Order History.
-- One row per order, in its own table so order lists and reports never load the JSON.
--
-- New table only: no data is changed. Orders saved before this have no row and show current
-- figures.

CREATE TABLE "branch_order_creation_snapshots" (
  "order_id" TEXT NOT NULL,
  "snapshot" JSONB NOT NULL,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "branch_order_creation_snapshots_pkey" PRIMARY KEY ("order_id")
);

ALTER TABLE "branch_order_creation_snapshots"
  ADD CONSTRAINT "branch_order_creation_snapshots_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "branch_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
