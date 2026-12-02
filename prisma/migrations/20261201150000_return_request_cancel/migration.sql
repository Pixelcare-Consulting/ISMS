-- Cancel a Return / Replacement at any open step (Pending CS, Pending TL, Approved, Pending SC,
-- Awaiting Stock), branch and service center alike. A completed request cannot be cancelled.
-- The unit gets back the status it had before the request and the sale reopens.
--
-- Adds only: nothing is removed or changed. Safe to rerun.

-- AlterEnum (the new value is not used in this migration).
ALTER TYPE "ReturnRequestStatus" ADD VALUE IF NOT EXISTS 'cancelled';

-- AlterTable
ALTER TABLE "branch_return_requests"
  ADD COLUMN IF NOT EXISTS "cancelled_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "cancelled_by_id" TEXT,
  ADD COLUMN IF NOT EXISTS "cancel_reason" TEXT;

ALTER TABLE "service_center_return_requests"
  ADD COLUMN IF NOT EXISTS "cancelled_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "cancelled_by_id" TEXT,
  ADD COLUMN IF NOT EXISTS "cancel_reason" TEXT;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'branch_return_requests_cancelled_by_id_fkey') THEN
    ALTER TABLE "branch_return_requests" ADD CONSTRAINT "branch_return_requests_cancelled_by_id_fkey"
      FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_center_return_requests_cancelled_by_id_fkey') THEN
    ALTER TABLE "service_center_return_requests" ADD CONSTRAINT "service_center_return_requests_cancelled_by_id_fkey"
      FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Sales & ATR step label for the new status, on every tenant that has the group.
INSERT INTO "reason_status_codes" (
  "id", "tenant_id", "reason_status_id", "name", "code", "color", "sort_order", "is_system", "updated_at"
)
SELECT gen_random_uuid()::text, rs.tenant_id, rs.id, 'Cancelled', 'cancelled', 'rose', 11, true, NOW()
FROM "reason_statuses" rs
WHERE rs.category = 'sales_atr'
  AND NOT EXISTS (
    SELECT 1 FROM "reason_status_codes" rsc
    WHERE rsc.reason_status_id = rs.id AND rsc.code = 'cancelled'
  );

-- Returns -> Cancel checkbox. Keep in sync with prisma/seed-data.ts.
INSERT INTO "permissions" ("id", "slug", "name", "created_at", "updated_at")
VALUES (gen_random_uuid()::text, 'returns.cancel', 'Cancel return / replacement', NOW(), NOW())
ON CONFLICT ("slug") DO NOTHING;

-- Ticked on the roles that could already back out of a request (Reject at CS / TL, or reject
-- at the service center). Untick it in Settings -> Roles to take it away.
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "created_at")
SELECT gen_random_uuid()::text, granted."role_id", cancel."id", NOW()
FROM (
  SELECT DISTINCT existing."role_id"
  FROM "role_permissions" AS existing
  INNER JOIN "permissions" AS gate
    ON gate."id" = existing."permission_id"
    AND gate."slug" IN ('returns.evaluate', 'returns.approve', 'service_centers.returns.process')
  INNER JOIN "roles" AS r ON r."id" = existing."role_id" AND r."deleted_at" IS NULL
) AS granted
CROSS JOIN "permissions" AS cancel
WHERE cancel."slug" = 'returns.cancel'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
