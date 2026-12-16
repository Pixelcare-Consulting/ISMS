-- Company Settings -> Printed documents: each letterhead (Header 1, Header 2) carries its own
-- company name, printed above its address lines. Blank prints no name line, as before.
-- Safe to rerun. Columns are added only; nothing is removed or changed.

ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "document_header_company_name" TEXT;
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "second_document_header_company_name" TEXT;
