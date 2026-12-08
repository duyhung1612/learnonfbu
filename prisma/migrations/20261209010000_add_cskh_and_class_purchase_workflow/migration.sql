-- Add SupportMessage (CSKH inbox), AppSetting CSKH contact/bank fields, and ClassMaterialOrder approval/enrollment tracking

DO $$ BEGIN
  CREATE TYPE "SupportTopic" AS ENUM ('CLASS_PURCHASE', 'ACCOUNT_HELP', 'GENERAL');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "SupportMessageStatus" AS ENUM ('NEW', 'REPLIED', 'RESOLVED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "AppSetting"
  ADD COLUMN IF NOT EXISTS "supportEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "supportDisplayName" TEXT NOT NULL DEFAULT 'CSKH Learn on FBU',
  ADD COLUMN IF NOT EXISTS "supportMessengerUrl" TEXT NOT NULL DEFAULT 'https://www.facebook.com/nguyendhung.1612',
  ADD COLUMN IF NOT EXISTS "supportZaloPhone" TEXT NOT NULL DEFAULT '0356458178',
  ADD COLUMN IF NOT EXISTS "supportBankInfo" TEXT;

ALTER TABLE "ClassMaterialOrder"
  ADD COLUMN IF NOT EXISTS "paymentConfirmed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "enrolledAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "reviewedById" TEXT,
  ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3);

DO $$ BEGIN
  ALTER TABLE "ClassMaterialOrder"
    ADD CONSTRAINT "ClassMaterialOrder_reviewedById_fkey"
    FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "SupportMessage" (
  "id" TEXT NOT NULL,
  "ticketCode" TEXT NOT NULL,
  "userId" TEXT,
  "classId" TEXT,
  "topic" "SupportTopic" NOT NULL DEFAULT 'CLASS_PURCHASE',
  "senderName" TEXT NOT NULL,
  "senderContact" TEXT NOT NULL,
  "studentCode" TEXT,
  "message" TEXT NOT NULL,
  "channel" TEXT NOT NULL DEFAULT 'WEB',
  "status" "SupportMessageStatus" NOT NULL DEFAULT 'NEW',
  "adminReply" TEXT,
  "repliedById" TEXT,
  "repliedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "SupportMessage_ticketCode_key"
  ON "SupportMessage"("ticketCode");
CREATE INDEX IF NOT EXISTS "SupportMessage_status_createdAt_idx"
  ON "SupportMessage"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "SupportMessage_classId_createdAt_idx"
  ON "SupportMessage"("classId", "createdAt");
CREATE INDEX IF NOT EXISTS "SupportMessage_userId_createdAt_idx"
  ON "SupportMessage"("userId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "SupportMessage"
    ADD CONSTRAINT "SupportMessage_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "SupportMessage"
    ADD CONSTRAINT "SupportMessage_repliedById_fkey"
    FOREIGN KEY ("repliedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "SupportMessage"
    ADD CONSTRAINT "SupportMessage_classId_fkey"
    FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
