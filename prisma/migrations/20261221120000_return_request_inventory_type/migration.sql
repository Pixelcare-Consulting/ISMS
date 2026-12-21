-- Inventory Type picked in Process Return (Service Return box); printed on the ODRF.
ALTER TABLE "branch_return_requests" ADD COLUMN IF NOT EXISTS "inventory_type" TEXT;
ALTER TABLE "service_center_return_requests" ADD COLUMN IF NOT EXISTS "inventory_type" TEXT;
