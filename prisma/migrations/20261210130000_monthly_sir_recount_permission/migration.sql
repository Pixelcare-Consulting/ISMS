-- Monthly SIR -> Recount checkbox.
-- Recounts a variance line on an open P-Count. View does not include it.
-- Roles that already manage inventory keep the action they have today.
-- Safe to rerun. Rows are inserted only; nothing is removed or changed.
-- Keep in sync with src/features/monthly-sir/constants/monthly-sir-permissions.ts.

INSERT INTO "permissions" ("id", "slug", "name", "created_at", "updated_at")
VALUES (
  gen_random_uuid()::text,
  'inventory.monthly_sir.recount',
  'Recount a variance line on an open P-Count',
  NOW(),
  NOW()
)
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "created_at")
SELECT gen_random_uuid()::text, granted."role_id", recount."id", NOW()
FROM (
  SELECT DISTINCT existing."role_id"
  FROM "role_permissions" AS existing
  INNER JOIN "permissions" AS gate
    ON gate."id" = existing."permission_id"
    AND gate."slug" = 'inventory.manage'
  INNER JOIN "roles" AS r ON r."id" = existing."role_id" AND r."deleted_at" IS NULL
) AS granted
CROSS JOIN "permissions" AS recount
WHERE recount."slug" = 'inventory.monthly_sir.recount'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
