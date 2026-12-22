-- Add configurable daily attempt limits for standard and premium students
ALTER TABLE "AppSetting"
  ADD COLUMN IF NOT EXISTS "freeStudentDailyMaxAttempts" INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS "premiumStudentDailyMaxAttempts" INTEGER NOT NULL DEFAULT 20;
