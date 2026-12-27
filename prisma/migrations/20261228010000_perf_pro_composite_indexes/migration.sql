-- Performance composite indexes for Vercel Pro concurrency & lower DB latency
CREATE INDEX IF NOT EXISTS "Attempt_studentId_examId_deletedAt_startedAt_idx"
  ON "Attempt" ("studentId", "examId", "deletedAt", "startedAt");

CREATE INDEX IF NOT EXISTS "ClassEnrollment_classId_approvalStatus_studentId_idx"
  ON "ClassEnrollment" ("classId", "approvalStatus", "studentId");

CREATE INDEX IF NOT EXISTS "ExamClass_classId_examId_idx"
  ON "ExamClass" ("classId", "examId");
