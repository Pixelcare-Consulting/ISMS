-- Profile Settings guides: a video file or an https link per row.
CREATE TABLE "guides" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "url" TEXT,
  "file_name" TEXT,
  "storage_path" TEXT,
  "mime_type" TEXT,
  "size_bytes" INTEGER,
  "created_by_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "guides_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "guides_tenant_id_idx" ON "guides"("tenant_id");

ALTER TABLE "guides"
  ADD CONSTRAINT "guides_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "guides"
  ADD CONSTRAINT "guides_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "permissions" ("id", "slug", "name", "created_at", "updated_at")
VALUES
  (gen_random_uuid()::text, 'guides.view', 'View guides', NOW(), NOW()),
  (gen_random_uuid()::text, 'guides.manage', 'Manage guides', NOW(), NOW())
ON CONFLICT ("slug") DO NOTHING;

-- Tenant Admin and Super Admin can open and change guides. Other roles stay unset.
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "created_at")
SELECT gen_random_uuid()::text, r."id", p."id", NOW()
FROM "roles" AS r
INNER JOIN "permissions" AS p ON p."slug" IN ('guides.view', 'guides.manage')
WHERE r."slug" IN ('tenant_admin', 'super_admin')
  AND r."deleted_at" IS NULL
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
