-- AlterTable
ALTER TABLE "User"
ADD COLUMN IF NOT EXISTS "premiumBonusCoins" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "premiumBonusGrantedAt" TIMESTAMP(3);

-- Backfill existing Premium accounts once so already-upgraded Premium users also receive 1,000 Xu Cham
UPDATE "User"
SET "premiumBonusCoins" = 1000,
    "premiumBonusGrantedAt" = CURRENT_TIMESTAMP
WHERE "isPremium" = true
  AND "premiumBonusGrantedAt" IS NULL
  AND "premiumBonusCoins" = 0;
