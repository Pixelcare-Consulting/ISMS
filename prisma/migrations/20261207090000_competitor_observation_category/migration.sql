-- Market Survey category typed on an observation.
-- Nullable so existing rows still load. New and edited rows require a category in the app.

ALTER TABLE "competitor_observations" ADD COLUMN IF NOT EXISTS "category" VARCHAR(120);
