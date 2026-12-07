-- Enforce mandatory password change after Admin password reset (S1 / P1-13 / R12.1)
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
