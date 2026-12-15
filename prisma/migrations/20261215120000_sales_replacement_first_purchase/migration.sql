-- Replacements keep the unit's first purchase (date and invoice no.), carried forward when a
-- replacement unit is replaced again, so the details dialog can show the first DOP.
-- Safe to rerun. Columns are added only; existing rows stay null (no backfill).

ALTER TABLE "sales_replacements" ADD COLUMN IF NOT EXISTS "first_invoice_date" TIMESTAMP(3);
ALTER TABLE "sales_replacements" ADD COLUMN IF NOT EXISTS "first_invoice_no" TEXT;
