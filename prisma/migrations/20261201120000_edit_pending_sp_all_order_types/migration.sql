-- "Edit while Pending SP" for special and auto-replenish orders, as Manual already has.
--
-- Editing a Pending SP order now checks only the type's own Edit while Pending SP checkbox.
-- Create covers drafts only. Keep in sync with
-- src/features/roles/constants/workflow-step-permissions.ts.
--
-- Rows only: nothing is removed or changed. Safe to rerun.

-- 1. Catalog rows.
INSERT INTO "permissions" ("id", "slug", "name", "created_at", "updated_at")
VALUES
  (gen_random_uuid()::text, 'orders.special.edit_pending', 'Edit special orders while Pending SP', NOW(), NOW()),
  (gen_random_uuid()::text, 'orders.auto_replenish.edit_pending', 'Edit auto-replenish orders while Pending SP', NOW(), NOW())
ON CONFLICT ("slug") DO NOTHING;

-- 2. Same defaults as Manual: Product Specialist and Team Leader.
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "created_at")
SELECT gen_random_uuid()::text, r."id", p."id", NOW()
FROM (
  VALUES
    ('ps', 'orders.special.edit_pending'),
    ('ps', 'orders.auto_replenish.edit_pending'),
    ('tl', 'orders.special.edit_pending'),
    ('tl', 'orders.auto_replenish.edit_pending')
) AS grant_row ("role_slug", "permission_slug")
INNER JOIN "roles" AS r ON r."slug" = grant_row."role_slug" AND r."deleted_at" IS NULL
INNER JOIN "permissions" AS p ON p."slug" = grant_row."permission_slug"
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

-- 3. Manual Create used to allow editing at Pending SP. Roles that relied on it keep it
-- through the Manual Edit while Pending SP checkbox (untick it in Settings -> Roles to stop).
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "created_at")
SELECT gen_random_uuid()::text, r."id", p."id", NOW()
FROM "roles" AS r
INNER JOIN "role_permissions" AS existing ON existing."role_id" = r."id"
INNER JOIN "permissions" AS held ON held."id" = existing."permission_id"
  AND held."slug" = 'orders.manual.create'
INNER JOIN "permissions" AS p ON p."slug" = 'orders.manual.edit_pending'
WHERE r."deleted_at" IS NULL
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
