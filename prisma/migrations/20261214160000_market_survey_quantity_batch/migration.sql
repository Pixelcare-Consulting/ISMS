-- Market Survey: units seen on each observation, and a shared id for observations
-- logged together in one request. Both nullable so earlier observations still load.
ALTER TABLE "competitor_observations" ADD COLUMN IF NOT EXISTS "quantity" INTEGER;
ALTER TABLE "competitor_observations" ADD COLUMN IF NOT EXISTS "batch_id" TEXT;

CREATE INDEX IF NOT EXISTS "competitor_observations_tenant_id_batch_id_idx"
  ON "competitor_observations"("tenant_id", "batch_id");
