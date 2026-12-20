-- Add global profile check campaign fields on AppSetting and per-user verification tracking on User
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "profileVerifiedVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "profileVerifiedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "User_role_status_profileVerifiedVersion_idx"
  ON "User"("role", "status", "profileVerifiedVersion");

ALTER TABLE "AppSetting"
  ADD COLUMN IF NOT EXISTS "profileCheckEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "profileCheckVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "profileCheckStartedAt" TIMESTAMP(3);
