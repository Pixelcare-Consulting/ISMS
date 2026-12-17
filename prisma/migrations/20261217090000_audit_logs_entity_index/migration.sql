-- Approval history reads an order's create/edit audit rows by entity id.
CREATE INDEX IF NOT EXISTS "audit_logs_tenant_id_entity_type_entity_id_idx"
ON "audit_logs"("tenant_id", "entity_type", "entity_id");
