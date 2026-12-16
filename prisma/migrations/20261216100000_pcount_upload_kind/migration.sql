-- Scheduled (promodiser) vs non-scheduled (Team Leader) Upload P-COUNT.
CREATE TYPE "PcountUploadKind" AS ENUM ('scheduled', 'non_scheduled');

ALTER TABLE "stock_count_sessions" ADD COLUMN "upload_kind" "PcountUploadKind";

-- Same checkboxes, renamed to match the two upload buttons. Grants are unchanged.
UPDATE "permissions" SET "name" = 'Upload P-COUNT (Scheduled) — promodiser', "updated_at" = NOW()
WHERE "slug" = 'inventory.monthly_sir.upload_scheduled';
UPDATE "permissions" SET "name" = 'Upload P-COUNT (Not Scheduled) — Team Leader', "updated_at" = NOW()
WHERE "slug" = 'inventory.monthly_sir.upload_slots';
