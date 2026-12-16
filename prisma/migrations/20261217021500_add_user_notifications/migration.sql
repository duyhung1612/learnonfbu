-- CreateTable
CREATE TABLE IF NOT EXISTS "UserNotification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'ADMIN_COIN_GIFT',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "amountCoins" INTEGER,
    "note" TEXT,
    "createdById" TEXT,
    "dismissedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserNotification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "UserNotification_userId_dismissedAt_createdAt_idx"
    ON "UserNotification"("userId", "dismissedAt", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "UserNotification_createdById_idx"
    ON "UserNotification"("createdById");

-- CreateIndex (partial index cho truy vấn thông báo chưa đóng)
CREATE INDEX IF NOT EXISTS "UserNotification_userId_active_idx"
    ON "UserNotification"("userId", "createdAt" DESC)
    WHERE "dismissedAt" IS NULL;

-- AddForeignKey
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'UserNotification_userId_fkey'
    ) THEN
        ALTER TABLE "UserNotification"
        ADD CONSTRAINT "UserNotification_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'UserNotification_createdById_fkey'
    ) THEN
        ALTER TABLE "UserNotification"
        ADD CONSTRAINT "UserNotification_createdById_fkey"
        FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
