-- AlterTable: add timed Premium, timed Lock, and 30-day Trash soft-delete columns on User
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "premiumGrantedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "premiumExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "lockedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "lockedUntil" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "lockReason" TEXT,
  ADD COLUMN IF NOT EXISTS "lockedById" TEXT,
  ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "deletedById" TEXT,
  ADD COLUMN IF NOT EXISTS "deletedReason" TEXT,
  ADD COLUMN IF NOT EXISTS "deletedOriginalUsername" TEXT,
  ADD COLUMN IF NOT EXISTS "deletedOriginalEmail" TEXT,
  ADD COLUMN IF NOT EXISTS "deletedOriginalPhone" TEXT,
  ADD COLUMN IF NOT EXISTS "deletedPreviousStatus" "UserStatus";

-- CreateIndex
CREATE INDEX IF NOT EXISTS "User_deletedAt_idx" ON "User"("deletedAt");
CREATE INDEX IF NOT EXISTS "User_status_lockedUntil_idx" ON "User"("status", "lockedUntil");
CREATE INDEX IF NOT EXISTS "User_isPremium_premiumExpiresAt_idx" ON "User"("isPremium", "premiumExpiresAt");

-- Clean up legacy pending password reset requests where email did not match or account did not exist.
-- No email is sent and no active student is kicked from class; history is preserved as archived.
UPDATE "AccessLog"
SET
  "action" = 'PASSWORD_RESET_REQUEST_ARCHIVED',
  "detail" = COALESCE("detail", 'Yêu cầu cấp lại mật khẩu') || ' [Đã dọn theo quy tắc mới — Gmail chưa khớp/tài khoản chưa khớp, không gửi Gmail]'
WHERE "action" = 'PASSWORD_RESET_REQUEST'
  AND (
    "userId" IS NULL
    OR "detail" LIKE '%chưa khớp%'
    OR "detail" LIKE '%không tồn tại%'
    OR "detail" LIKE '%chưa có Gmail%'
  );
