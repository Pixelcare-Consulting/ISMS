-- Monthly SIR -> Approve extra monthly count.
-- Accounting uses this to approve a later count by the same account at the
-- same branch in the same month. Approve and Manage inventory do not include it.
-- Safe to rerun. The catalog row is inserted only; nothing is granted or removed.
-- Keep in sync with src/features/monthly-sir/constants/monthly-sir-permissions.ts.

INSERT INTO "permissions" ("id", "slug", "name", "created_at", "updated_at")
VALUES (
  gen_random_uuid()::text,
  'inventory.monthly_sir.approve_extra',
  'Approve extra monthly count',
  NOW(),
  NOW()
)
ON CONFLICT ("slug") DO NOTHING;
