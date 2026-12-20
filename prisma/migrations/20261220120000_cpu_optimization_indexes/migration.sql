-- Additive composite & foreign-key indexes to cut CPU and scan time on hot queries
CREATE INDEX IF NOT EXISTS "Class_teacherId_idx"
  ON "Class"("teacherId");

CREATE INDEX IF NOT EXISTS "ClassMaterialOrder_extraClassId_idx"
  ON "ClassMaterialOrder"("extraClassId");

CREATE INDEX IF NOT EXISTS "Attempt_deletedAt_status_submittedAt_idx"
  ON "Attempt"("deletedAt", "status", "submittedAt");

CREATE INDEX IF NOT EXISTS "AttemptAnswer_questionId_idx"
  ON "AttemptAnswer"("questionId");

CREATE INDEX IF NOT EXISTS "AccessLog_action_createdAt_idx"
  ON "AccessLog"("action", "createdAt");

CREATE INDEX IF NOT EXISTS "FeedbackReport_examId_idx"
  ON "FeedbackReport"("examId");

CREATE INDEX IF NOT EXISTS "FeedbackReport_questionId_idx"
  ON "FeedbackReport"("questionId");

CREATE INDEX IF NOT EXISTS "ReviewCard_examId_idx"
  ON "ReviewCard"("examId");

CREATE INDEX IF NOT EXISTS "ReviewCard_questionId_idx"
  ON "ReviewCard"("questionId");
