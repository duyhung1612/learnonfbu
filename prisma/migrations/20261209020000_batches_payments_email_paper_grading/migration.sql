-- Batches, Module Isolation & +3 Attempts, Automated SePay/MoMo Payments, Gmail Notifications, Reduce Motion, Paper Exam Grading, and Class Capacity Scaling

DO $$ BEGIN
  CREATE TYPE "MaterialOrderType" AS ENUM ('SINGLE_MODULE', 'BUNDLE_2_MODULES', 'EXTRA_ATTEMPTS');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "PaymentProvider" AS ENUM ('MANUAL', 'SEPAY_VIETQR', 'MOMO');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "AttemptSource" AS ENUM ('ONLINE', 'PAPER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "SaleBatch" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "singleModulePrice" INTEGER NOT NULL DEFAULT 20000,
  "bundle2ModulesPrice" INTEGER NOT NULL DEFAULT 40000,
  "extraAttemptsPrice" INTEGER NOT NULL DEFAULT 15000,
  "extraAttemptsCount" INTEGER NOT NULL DEFAULT 3,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "purgedAt" TIMESTAMP(3),
  "purgedCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "SaleBatch_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "SaleBatch_code_key" ON "SaleBatch"("code");
CREATE INDEX IF NOT EXISTS "SaleBatch_isActive_endsAt_idx" ON "SaleBatch"("isActive", "endsAt");

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "email" TEXT,
  ADD COLUMN IF NOT EXISTS "reduceMotion" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "User_email_idx" ON "User"("email");

ALTER TABLE "Class"
  ADD COLUMN IF NOT EXISTS "moduleGroup" TEXT,
  ADD COLUMN IF NOT EXISTS "isCommonModule" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Class" ALTER COLUMN "maxCapacity" SET DEFAULT 2000;
UPDATE "Class" SET "maxCapacity" = 2000 WHERE "maxCapacity" < 2000 AND "code" <> 'ED1';

ALTER TABLE "Exam" ALTER COLUMN "maxAttempts" SET DEFAULT 3;

ALTER TABLE "Attempt"
  ADD COLUMN IF NOT EXISTS "source" "AttemptSource" NOT NULL DEFAULT 'ONLINE',
  ADD COLUMN IF NOT EXISTS "paperSheetFileName" TEXT,
  ADD COLUMN IF NOT EXISTS "paperAiSummary" JSONB,
  ADD COLUMN IF NOT EXISTS "lowAttemptEmailSentAt" TIMESTAMP(3);

ALTER TABLE "ClassEnrollment"
  ADD COLUMN IF NOT EXISTS "batchId" TEXT,
  ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "expiryReminderSentAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "sourceOrderId" TEXT;

CREATE INDEX IF NOT EXISTS "ClassEnrollment_batchId_idx" ON "ClassEnrollment"("batchId");
CREATE INDEX IF NOT EXISTS "ClassEnrollment_expiresAt_idx" ON "ClassEnrollment"("expiresAt");

DO $$ BEGIN
  ALTER TABLE "ClassEnrollment"
    ADD CONSTRAINT "ClassEnrollment_batchId_fkey"
    FOREIGN KEY ("batchId") REFERENCES "SaleBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "ClassMaterialOrder"
  ADD COLUMN IF NOT EXISTS "extraClassId" TEXT,
  ADD COLUMN IF NOT EXISTS "targetExamId" TEXT,
  ADD COLUMN IF NOT EXISTS "batchId" TEXT,
  ADD COLUMN IF NOT EXISTS "orderType" "MaterialOrderType" NOT NULL DEFAULT 'SINGLE_MODULE',
  ADD COLUMN IF NOT EXISTS "paymentProvider" "PaymentProvider" NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN IF NOT EXISTS "gatewayTxId" TEXT,
  ADD COLUMN IF NOT EXISTS "gatewayPayload" JSONB,
  ADD COLUMN IF NOT EXISTS "fulfilledAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "ClassMaterialOrder_gatewayTxId_key" ON "ClassMaterialOrder"("gatewayTxId");
CREATE INDEX IF NOT EXISTS "ClassMaterialOrder_batchId_idx" ON "ClassMaterialOrder"("batchId");

DO $$ BEGIN
  ALTER TABLE "ClassMaterialOrder"
    ADD CONSTRAINT "ClassMaterialOrder_extraClassId_fkey"
    FOREIGN KEY ("extraClassId") REFERENCES "Class"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ClassMaterialOrder"
    ADD CONSTRAINT "ClassMaterialOrder_targetExamId_fkey"
    FOREIGN KEY ("targetExamId") REFERENCES "Exam"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ClassMaterialOrder"
    ADD CONSTRAINT "ClassMaterialOrder_batchId_fkey"
    FOREIGN KEY ("batchId") REFERENCES "SaleBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "StudentExamExtraAttempt" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "examId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "batchId" TEXT,
  "extraAttempts" INTEGER NOT NULL DEFAULT 3,
  "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "StudentExamExtraAttempt_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "StudentExamExtraAttempt_orderId_key" ON "StudentExamExtraAttempt"("orderId");
CREATE INDEX IF NOT EXISTS "StudentExamExtraAttempt_studentId_examId_idx" ON "StudentExamExtraAttempt"("studentId", "examId");

DO $$ BEGIN
  ALTER TABLE "StudentExamExtraAttempt"
    ADD CONSTRAINT "StudentExamExtraAttempt_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "StudentExamExtraAttempt"
    ADD CONSTRAINT "StudentExamExtraAttempt_examId_fkey"
    FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "StudentExamExtraAttempt"
    ADD CONSTRAINT "StudentExamExtraAttempt_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "ClassMaterialOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "StudentExamExtraAttempt"
    ADD CONSTRAINT "StudentExamExtraAttempt_batchId_fkey"
    FOREIGN KEY ("batchId") REFERENCES "SaleBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "EmailNotificationLog" (
  "id" TEXT NOT NULL,
  "dedupKey" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "userId" TEXT,
  "toEmail" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "errorDetail" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "EmailNotificationLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "EmailNotificationLog_dedupKey_key" ON "EmailNotificationLog"("dedupKey");
CREATE INDEX IF NOT EXISTS "EmailNotificationLog_userId_createdAt_idx" ON "EmailNotificationLog"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "EmailNotificationLog_eventType_createdAt_idx" ON "EmailNotificationLog"("eventType", "createdAt");

DO $$ BEGIN
  ALTER TABLE "EmailNotificationLog"
    ADD CONSTRAINT "EmailNotificationLog_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

INSERT INTO "SaleBatch" (
  "id", "code", "name", "startsAt", "endsAt",
  "singleModulePrice", "bundle2ModulesPrice", "extraAttemptsPrice", "extraAttemptsCount",
  "isActive", "updatedAt"
)
VALUES (
  'batch_default_2026_12',
  'DOT-12-2026',
  'Đợt ôn thi Tiếng Anh 12/2026',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP + INTERVAL '20 days',
  20000,
  40000,
  15000,
  3,
  true,
  CURRENT_TIMESTAMP
)
ON CONFLICT ("code") DO NOTHING;
