-- Type a branch order had before an edit changed it. A Manual order a Team Leader edits
-- at Pending SP is saved as Special; this keeps it on the Manual list and in the creating
-- Product Specialist's history. Null when the type never changed.
ALTER TABLE "branch_orders" ADD COLUMN "converted_from_type" "BranchOrderType";

-- Backfill: Special orders whose create audit row says they started as Manual.
-- Rows only gain a value; nothing else changes. Safe to rerun.
UPDATE "branch_orders" AS o
SET "converted_from_type" = 'manual'
WHERE o."order_type" = 'special'
  AND o."converted_from_type" IS NULL
  AND EXISTS (
    SELECT 1
    FROM "audit_logs" AS a
    WHERE a."tenant_id" = o."tenant_id"
      AND a."entity_type" = 'BranchOrder'
      AND a."entity_id" = o."id"
      AND a."action" = 'order.created'
      AND a."metadata" ->> 'orderType' = 'manual'
  );
