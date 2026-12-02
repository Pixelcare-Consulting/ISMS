-- A multi-item sale can return / replace its items one at a time: after one line's request ends
-- (completed, rejected or cancelled), another line can be requested. Only one request is open
-- per sale at a time; the app enforces that through the sale's current-request pointer.
--
-- 1) branch_return_requests.sale_id is no longer unique (kept indexed).
-- 2) branch_sales_transactions.current_return_request_id points at the sale's latest request.
--    Backfilled from the one request each sale has today.
-- 3) service_center_sales_transactions.source_branch_sale_id is no longer unique: each
--    Service Return / Replacement on a branch sale gets its own SC copy.
--
-- No rows are removed. Safe to rerun.

-- 1) Requests per sale
DROP INDEX IF EXISTS "branch_return_requests_sale_id_key";
CREATE INDEX IF NOT EXISTS "branch_return_requests_sale_id_idx" ON "branch_return_requests"("sale_id");

-- 2) Current request pointer
ALTER TABLE "branch_sales_transactions"
  ADD COLUMN IF NOT EXISTS "current_return_request_id" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "branch_sales_transactions_current_return_request_id_key"
  ON "branch_sales_transactions"("current_return_request_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'branch_sales_transactions_current_return_request_id_fkey'
  ) THEN
    ALTER TABLE "branch_sales_transactions"
      ADD CONSTRAINT "branch_sales_transactions_current_return_request_id_fkey"
      FOREIGN KEY ("current_return_request_id") REFERENCES "branch_return_requests"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Until now a sale had at most one request, so it is the current one.
UPDATE "branch_sales_transactions" AS s
SET "current_return_request_id" = latest."id"
FROM (
  SELECT DISTINCT ON (r."sale_id") r."sale_id", r."id"
  FROM "branch_return_requests" AS r
  ORDER BY r."sale_id", r."created_at" DESC
) AS latest
WHERE s."id" = latest."sale_id"
  AND s."current_return_request_id" IS NULL;

-- 3) One SC copy per service request
DROP INDEX IF EXISTS "service_center_sales_transactions_source_branch_sale_id_key";
CREATE INDEX IF NOT EXISTS "service_center_sales_transactions_source_branch_sale_id_idx"
  ON "service_center_sales_transactions"("source_branch_sale_id");
