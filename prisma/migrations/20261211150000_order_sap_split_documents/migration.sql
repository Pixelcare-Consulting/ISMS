-- An order over 30 units posts as several ITRs / SOs (the pre-printed DR holds 30 serials).
-- sap_doc_entry / sap_doc_num stay as the first document; existing orders keep empty lists.
ALTER TABLE "branch_orders"
  ADD COLUMN "sap_doc_entries" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
  ADD COLUMN "sap_doc_nums" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

ALTER TABLE "service_center_orders"
  ADD COLUMN "sap_doc_entries" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
  ADD COLUMN "sap_doc_nums" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
