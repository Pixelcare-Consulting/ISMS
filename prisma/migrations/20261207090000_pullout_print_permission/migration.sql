-- Branch pull-outs -> Print Return Slip checkbox (client request: printing the RS gets its own
-- permission instead of coming with View).
--
-- Rows only: nothing is removed or changed. Safe to rerun.

-- Keep in sync with prisma/seed-data.ts.
INSERT INTO "permissions" ("id", "slug", "name", "created_at", "updated_at")
VALUES (gen_random_uuid()::text, 'pullouts.print', 'Print branch pull-out return slip', NOW(), NOW())
ON CONFLICT ("slug") DO NOTHING;

-- Ticked on every role that could already print (Pull-outs View showed the Print button), so
-- no one loses it on deploy. Untick it in Settings -> Roles to take it away.
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "created_at")
SELECT gen_random_uuid()::text, granted."role_id", print."id", NOW()
FROM (
  SELECT DISTINCT existing."role_id"
  FROM "role_permissions" AS existing
  INNER JOIN "permissions" AS gate
    ON gate."id" = existing."permission_id"
    AND gate."slug" = 'pullouts.view'
  INNER JOIN "roles" AS r ON r."id" = existing."role_id" AND r."deleted_at" IS NULL
) AS granted
CROSS JOIN "permissions" AS print
WHERE print."slug" = 'pullouts.print'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
