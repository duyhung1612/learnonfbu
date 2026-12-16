ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "lastActiveAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "lastActivePath" TEXT,
  ADD COLUMN IF NOT EXISTS "lastOfflineAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "User_role_status_lastActiveAt_idx"
  ON "User"("role", "status", "lastActiveAt");

CREATE INDEX IF NOT EXISTS "User_lastActiveAt_active_idx"
  ON "User"("lastActiveAt" DESC)
  WHERE "lastActiveAt" IS NOT NULL;
