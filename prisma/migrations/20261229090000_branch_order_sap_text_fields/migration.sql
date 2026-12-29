-- Supply Planning text sent to SAP at final approval. Both optional.
-- SAP Customer Ref. No. (NumAtCard, SO header) is 100 characters.
ALTER TABLE "branch_orders" ADD COLUMN "customer_ref_no" VARCHAR(100);
-- SAP row Special Instructions (U_Special_Instructions) is 50 characters.
ALTER TABLE "branch_order_details" ADD COLUMN "special_instructions" VARCHAR(50);
