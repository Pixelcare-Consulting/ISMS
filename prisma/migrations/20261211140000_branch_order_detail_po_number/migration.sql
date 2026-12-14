-- Supply Planning PO number on a branch order line.
-- Optional. SAP line PO Number (U_PO_Number) is 20 characters.
ALTER TABLE "branch_order_details" ADD COLUMN "po_number" VARCHAR(20);
