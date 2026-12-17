ALTER TABLE "AppSetting"
  ADD COLUMN IF NOT EXISTS "googleFormAutoCreateEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "googleFormAutoPausedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "googleFormAutoPauseReason" TEXT;

ALTER TABLE "FeedbackReport"
  ADD COLUMN IF NOT EXISTS "studentSeenReplyAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "FeedbackReport_userId_repliedAt_studentSeenReplyAt_idx"
  ON "FeedbackReport"("userId", "repliedAt", "studentSeenReplyAt");

ALTER TABLE "UserNotification"
  ADD COLUMN IF NOT EXISTS "actionUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "refId" TEXT;

CREATE INDEX IF NOT EXISTS "UserNotification_userId_type_refId_idx"
  ON "UserNotification"("userId", "type", "refId");

CREATE TABLE IF NOT EXISTS "GoogleFormSubmissionLog" (
  "id" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "sheetRow" INTEGER,
  "submittedAt" TEXT,
  "username" TEXT,
  "fullName" TEXT,
  "email" TEXT,
  "major" TEXT,
  "classesRaw" TEXT,
  "outcome" TEXT NOT NULL,
  "sheetStatus" TEXT NOT NULL,
  "reason" TEXT,
  "emailSent" BOOLEAN NOT NULL DEFAULT false,
  "createdUserId" TEXT,
  "ipAddress" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GoogleFormSubmissionLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "GoogleFormSubmissionLog_idempotencyKey_key"
  ON "GoogleFormSubmissionLog"("idempotencyKey");

CREATE INDEX IF NOT EXISTS "GoogleFormSubmissionLog_outcome_createdAt_idx"
  ON "GoogleFormSubmissionLog"("outcome", "createdAt");

CREATE INDEX IF NOT EXISTS "GoogleFormSubmissionLog_createdAt_idx"
  ON "GoogleFormSubmissionLog"("createdAt");

CREATE INDEX IF NOT EXISTS "GoogleFormSubmissionLog_username_idx"
  ON "GoogleFormSubmissionLog"("username");
