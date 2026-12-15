-- Company Settings -> Printed documents: a second letterhead (Header 2) and a per-printable
-- choice between Header 1 and Header 2. Existing tenants keep printing Header 1 everywhere.
-- Safe to rerun. Columns are added only; nothing is removed or changed.
-- Keep in sync with src/features/tenants/types/print-letterheads.ts.

ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "second_document_header" TEXT;
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "second_letterhead_logo" TEXT;
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "print_letterhead_assignments" JSONB;
