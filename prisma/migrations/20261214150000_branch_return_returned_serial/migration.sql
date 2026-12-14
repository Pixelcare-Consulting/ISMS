-- Unit a branch sale line held when its return / replacement was requested. A same-invoice
-- replacement puts the new unit on the line; the finished request then stays with the old
-- unit, so the new unit reads Sold and can be returned or replaced again.
ALTER TABLE "branch_return_requests" ADD COLUMN "returned_serial_number_id" TEXT;

CREATE INDEX "branch_return_requests_returned_serial_number_id_idx" ON "branch_return_requests"("returned_serial_number_id");

ALTER TABLE "branch_return_requests" ADD CONSTRAINT "branch_return_requests_returned_serial_number_id_fkey" FOREIGN KEY ("returned_serial_number_id") REFERENCES "serial_numbers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill 1: every request on a line gets the unit the line holds now. True for open
-- requests, returns, new-invoice replacements and service replacements (the line keeps
-- the returned unit in all of those).
UPDATE "branch_return_requests" AS r
SET "returned_serial_number_id" = d."serial_number_id"
FROM "branch_sales_transaction_details" AS d
WHERE r."sale_detail_id" = d."id"
  AND r."returned_serial_number_id" IS NULL
  AND d."serial_number_id" IS NOT NULL;

-- Backfill 2: finished same-invoice replacements. The line now holds the new unit, recorded
-- as a replacement on the same invoice; point the request back at the unit it replaced.
-- Skipped when the line's unit was itself replaced later (a new-invoice or service
-- replacement of the new unit), so that later request keeps blocking the line.
UPDATE "branch_return_requests" AS r
SET "returned_serial_number_id" = sr."original_serial_number_id"
FROM "branch_sales_transaction_details" AS d,
     "branch_sales_transactions" AS s,
     "sales_replacements" AS sr
WHERE r."sale_detail_id" = d."id"
  AND r."status" = 'completed'
  AND r."action_type" = 'replacement'
  AND s."id" = r."sale_id"
  AND sr."sale_id" = r."sale_id"
  AND sr."tenant_id" = r."tenant_id"
  AND sr."replacement_serial_number_id" = d."serial_number_id"
  AND sr."replacement_invoice_no" = s."transaction_no"
  AND sr."original_serial_number_id" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM "sales_replacements" AS later
    WHERE later."sale_id" = r."sale_id"
      AND later."original_serial_number_id" = d."serial_number_id"
  );

-- Backfill 3: a sale closed only because its replaced lines counted as done reopens once a
-- line's new unit is sold again, the same ATR a finished request now leaves
-- (settleSaleAtrAfterReturn). Sales with an open request, or every line still returned or
-- replaced, stay as they are.
UPDATE "branch_sales_transactions" AS s
SET "atr_status" = 'open'
WHERE s."atr_status" = 'closed'
  AND NOT EXISTS (
    SELECT 1
    FROM "branch_return_requests" AS o
    WHERE o."sale_id" = s."id"
      AND o."status" IN ('pending_cs', 'pending_tl', 'approved', 'pending_sc', 'awaiting_stock')
  )
  AND EXISTS (
    SELECT 1
    FROM "branch_return_requests" AS swap
    JOIN "branch_sales_transaction_details" AS sd ON sd."id" = swap."sale_detail_id"
    WHERE swap."sale_id" = s."id"
      AND swap."status" = 'completed'
      AND swap."returned_serial_number_id" IS DISTINCT FROM sd."serial_number_id"
      AND swap."returned_serial_number_id" IS NOT NULL
  )
  AND EXISTS (
    SELECT 1
    FROM "branch_sales_transaction_details" AS d
    WHERE d."sales_id" = s."id"
      AND NOT EXISTS (
        SELECT 1
        FROM "branch_return_requests" AS r
        WHERE r."sale_id" = s."id"
          AND r."status" = 'completed'
          AND (r."sale_detail_id" IS NULL OR r."sale_detail_id" = d."id")
          AND (r."returned_serial_number_id" IS NULL OR r."returned_serial_number_id" = d."serial_number_id")
      )
  );
