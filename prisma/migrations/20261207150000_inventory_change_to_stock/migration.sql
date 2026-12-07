-- Change to stock: a defective unit can return to stock when this checkbox is ticked
-- and the branch is in the person's area. The catalog row is inserted here.
-- Existing roles stay unticked so an admin assigns it. Safe to rerun.
-- Super Admin receives the full catalog on seed; this migration does not tick roles.

INSERT INTO "permissions" ("id", "slug", "name", "created_at", "updated_at")
VALUES (
  gen_random_uuid()::text,
  'inventory.change_to_stock',
  'Change to stock',
  NOW(),
  NOW()
)
ON CONFLICT ("slug") DO NOTHING;
