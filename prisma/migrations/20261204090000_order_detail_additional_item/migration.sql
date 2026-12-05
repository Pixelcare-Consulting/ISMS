-- Branch order line: added through Additional item. Such a line keeps the order Special
-- (no Max Qty check) even when the model is on the branch planogram.
ALTER TABLE "branch_order_details" ADD COLUMN "additional_item" BOOLEAN NOT NULL DEFAULT false;
