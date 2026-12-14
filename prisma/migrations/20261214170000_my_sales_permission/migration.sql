-- Sales & Returns -> My sales checkbox.
-- My sales used to open for anyone with Reports view or Sales create. It now has
-- its own permission. Roles that could open it before get the new checkbox, so
-- nobody loses access today; admins can then untick it per role.
-- Safe to rerun. Rows are inserted only; nothing is removed or changed.
-- Keep in sync with src/features/sales/constants/my-sales-permissions.ts.

INSERT INTO "permissions" ("id", "slug", "name", "created_at", "updated_at")
VALUES (
  gen_random_uuid()::text,
  'sales.my_sales.view',
  'View My sales',
  NOW(),
  NOW()
)
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "created_at")
SELECT gen_random_uuid()::text, granted."role_id", my_sales."id", NOW()
FROM (
  SELECT DISTINCT existing."role_id"
  FROM "role_permissions" AS existing
  INNER JOIN "permissions" AS gate
    ON gate."id" = existing."permission_id"
    AND gate."slug" IN ('reports.view', 'sales.create')
  INNER JOIN "roles" AS r ON r."id" = existing."role_id" AND r."deleted_at" IS NULL
) AS granted
CROSS JOIN "permissions" AS my_sales
WHERE my_sales."slug" = 'sales.my_sales.view'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
