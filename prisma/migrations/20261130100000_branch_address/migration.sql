-- Branches keep their SAP warehouse address (OWHS Address tab: Street, Block, City, County, …)
-- as one line, written by the warehouse branch sync and printed on pull-out slips.
--
-- Adds a nullable column: no data is changed. Branches stay blank until the next branch sync.

ALTER TABLE "branches" ADD COLUMN IF NOT EXISTS "address" TEXT;
