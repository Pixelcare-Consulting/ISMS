-- Settings -> Users: Reset session and Enable / disable account get their own checkboxes
-- instead of coming with Manage users.
--
-- Rows only: nothing is removed or changed. Safe to rerun.

-- Keep in sync with prisma/seed-data.ts.
INSERT INTO "permissions" ("id", "slug", "name", "created_at", "updated_at")
VALUES
  (gen_random_uuid()::text, 'users.reset_session', 'Reset user sessions', NOW(), NOW()),
  (gen_random_uuid()::text, 'users.enable_account', 'Enable or disable user accounts', NOW(), NOW())
ON CONFLICT ("slug") DO NOTHING;

-- Ticked on every role that could already use both buttons (Manage users), so no one loses
-- them on deploy. Untick them in Settings -> Roles to take them away.
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "created_at")
SELECT gen_random_uuid()::text, granted."role_id", added."id", NOW()
FROM (
  SELECT DISTINCT existing."role_id"
  FROM "role_permissions" AS existing
  INNER JOIN "permissions" AS gate
    ON gate."id" = existing."permission_id"
    AND gate."slug" = 'users.manage'
  INNER JOIN "roles" AS r ON r."id" = existing."role_id" AND r."deleted_at" IS NULL
) AS granted
CROSS JOIN "permissions" AS added
WHERE added."slug" IN ('users.reset_session', 'users.enable_account')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
