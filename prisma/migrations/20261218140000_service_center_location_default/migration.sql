-- A service center's default location. Its name is the address printed on the ODRF.
ALTER TABLE "service_center_locations" ADD COLUMN "is_default" BOOLEAN NOT NULL DEFAULT false;

-- Prisma cannot express a partial unique index, so it lives only here.
CREATE UNIQUE INDEX "service_center_locations_default_uq"
  ON "service_center_locations" ("service_center_id")
  WHERE "is_default";
