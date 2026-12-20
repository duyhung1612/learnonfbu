-- Add per-account slogan preferences on User with nullable FK to SloganTemplate

DO $$
BEGIN
  CREATE TYPE "SloganPreferenceMode" AS ENUM ('DEFAULT', 'TEMPLATE', 'CUSTOM');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE TYPE "SloganSpeedMode" AS ENUM ('DEFAULT', 'SLOW', 'NORMAL', 'FAST');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "sloganEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "sloganMode" "SloganPreferenceMode" NOT NULL DEFAULT 'DEFAULT',
  ADD COLUMN IF NOT EXISTS "sloganTemplateId" TEXT,
  ADD COLUMN IF NOT EXISTS "sloganCustomText" TEXT,
  ADD COLUMN IF NOT EXISTS "sloganSpeedMode" "SloganSpeedMode" NOT NULL DEFAULT 'DEFAULT';

CREATE INDEX IF NOT EXISTS "User_sloganTemplateId_idx"
  ON "User"("sloganTemplateId");

DO $$
BEGIN
  ALTER TABLE "User"
    ADD CONSTRAINT "User_sloganTemplateId_fkey"
    FOREIGN KEY ("sloganTemplateId") REFERENCES "SloganTemplate"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
