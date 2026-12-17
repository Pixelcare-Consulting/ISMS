-- Delivery remarks (client request): a free-text note on branch and service center deliveries,
-- editable at any stage by roles with the new Edit remarks checkbox.
--
-- Adds nullable columns and permission rows only: no existing data changes. Safe to rerun.

ALTER TABLE "branch_deliveries" ADD COLUMN IF NOT EXISTS "remarks" TEXT;
ALTER TABLE "service_center_deliveries" ADD COLUMN IF NOT EXISTS "remarks" TEXT;

-- Keep in sync with prisma/seed-data.ts.
INSERT INTO "permissions" ("id", "slug", "name", "created_at", "updated_at")
VALUES
  (gen_random_uuid()::text, 'logistics.delivery.remarks', 'Edit branch delivery remarks', NOW(), NOW()),
  (gen_random_uuid()::text, 'service_centers.logistics.remarks', 'Edit service center delivery remarks', NOW(), NOW())
ON CONFLICT ("slug") DO NOTHING;

-- New action, so no role loses anything: only Super Admin gets it (it holds every permission).
-- Tick it for other roles in Settings -> Roles.
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "created_at")
SELECT gen_random_uuid()::text, r."id", p."id", NOW()
FROM "roles" AS r
INNER JOIN "permissions" AS p
  ON p."slug" IN ('logistics.delivery.remarks', 'service_centers.logistics.remarks')
WHERE r."slug" = 'super_admin'
  AND r."deleted_at" IS NULL
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
