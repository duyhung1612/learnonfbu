-- Performance indexes for reducing Vercel Fluid Active CPU & Supabase query latency
CREATE INDEX IF NOT EXISTS "Attempt_studentId_deletedAt_status_idx"
  ON "Attempt" ("studentId", "deletedAt", "status");

CREATE INDEX IF NOT EXISTS "Attempt_studentId_deletedAt_startedAt_idx"
  ON "Attempt" ("studentId", "deletedAt", "startedAt");

CREATE INDEX IF NOT EXISTS "Attempt_deletedAt_startedAt_idx"
  ON "Attempt" ("deletedAt", "startedAt");

CREATE INDEX IF NOT EXISTS "AttemptAnswer_attemptId_answeredAt_idx"
  ON "AttemptAnswer" ("attemptId", "answeredAt");

CREATE INDEX IF NOT EXISTS "AttemptAnswer_attemptId_isCorrect_idx"
  ON "AttemptAnswer" ("attemptId", "isCorrect");

CREATE INDEX IF NOT EXISTS "EmailNotificationLog_status_createdAt_idx"
  ON "EmailNotificationLog" ("status", "createdAt");

CREATE INDEX IF NOT EXISTS "EmailNotificationLog_toEmail_status_createdAt_idx"
  ON "EmailNotificationLog" ("toEmail", "status", "createdAt");

CREATE INDEX IF NOT EXISTS "GoogleFormSubmissionLog_sheetRow_createdAt_idx"
  ON "GoogleFormSubmissionLog" ("sheetRow", "createdAt");
