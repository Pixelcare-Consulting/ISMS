-- Scheduled SAP checks (Settings -> SAP integration -> Scheduled checks): when the cron runs
-- Check SAP on its own for deliveries and pull-outs, plus the "Manage scheduled checks"
-- checkbox that edits it.
--
-- No tenant rows are inserted: a missing row means the defaults in code (deliveries every
-- 10 minutes, pull-outs at 10:00 and 22:00 Asia/Manila). Nothing existing is changed.

-- CreateEnum
CREATE TYPE "SapScheduledCheckJob" AS ENUM ('DELIVERY', 'PULLOUT');

-- CreateEnum
CREATE TYPE "SapScheduleMode" AS ENUM ('INTERVAL', 'DAILY_TIMES');

-- CreateEnum
CREATE TYPE "SapScheduledRunStatus" AS ENUM ('SUCCESS', 'PARTIAL', 'FAILED');

-- CreateTable
CREATE TABLE "sap_scheduled_checks" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "job" "SapScheduledCheckJob" NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "mode" "SapScheduleMode" NOT NULL,
    "interval_minutes" INTEGER NOT NULL,
    "daily_times" INTEGER[],
    "last_started_at" TIMESTAMP(3),
    "last_finished_at" TIMESTAMP(3),
    "last_status" "SapScheduledRunStatus",
    "last_summary" TEXT,
    "continuation" JSONB,
    "notice_state" JSONB,
    "updated_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sap_scheduled_checks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sap_scheduled_checks_updated_by_id_idx" ON "sap_scheduled_checks"("updated_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "sap_scheduled_checks_tenant_id_job_key" ON "sap_scheduled_checks"("tenant_id", "job");

-- AddForeignKey
ALTER TABLE "sap_scheduled_checks" ADD CONSTRAINT "sap_scheduled_checks_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sap_scheduled_checks" ADD CONSTRAINT "sap_scheduled_checks_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Keep in sync with prisma/seed-data.ts.
INSERT INTO "permissions" ("id", "slug", "name", "created_at", "updated_at")
VALUES (gen_random_uuid()::text, 'sap.schedule', 'Manage scheduled SAP checks', NOW(), NOW())
ON CONFLICT ("slug") DO NOTHING;

-- Ticked on every role that already manages the SAP integration, so someone can change the
-- schedule after deploy. Untick it in Settings -> Roles to take it away.
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "created_at")
SELECT gen_random_uuid()::text, granted."role_id", schedule."id", NOW()
FROM (
  SELECT DISTINCT existing."role_id"
  FROM "role_permissions" AS existing
  INNER JOIN "permissions" AS gate
    ON gate."id" = existing."permission_id"
    AND gate."slug" = 'sap.manage'
  INNER JOIN "roles" AS r ON r."id" = existing."role_id" AND r."deleted_at" IS NULL
) AS granted
CROSS JOIN "permissions" AS schedule
WHERE schedule."slug" = 'sap.schedule'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
