-- Status written on the uploaded P-Count file.
-- Null when the unit was not in the file. Uploading does not change inventory status.

ALTER TABLE "stock_count_lines" ADD COLUMN IF NOT EXISTS "counted_status_code" TEXT;
