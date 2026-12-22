-- Remark and system status of a unit before its first recount in a P-Count.
-- Null when it was never recounted, or was recounted before this was kept.
ALTER TABLE "stock_count_lines"
  ADD COLUMN IF NOT EXISTS "recounted_from_remark" TEXT,
  ADD COLUMN IF NOT EXISTS "recounted_from_status" TEXT;
