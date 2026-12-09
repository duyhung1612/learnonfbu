-- Add composite indexes for 2,000+ enrolled student scale across hot paths
CREATE INDEX IF NOT EXISTS "ClassMaterialOrder_status_paymentConfirmed_createdAt_idx"
  ON "ClassMaterialOrder"("status", "paymentConfirmed", "createdAt");

CREATE INDEX IF NOT EXISTS "ClassMaterialOrder_userId_createdAt_idx"
  ON "ClassMaterialOrder"("userId", "createdAt");

CREATE INDEX IF NOT EXISTS "ClassEnrollment_classId_studentId_idx"
  ON "ClassEnrollment"("classId", "studentId");

CREATE INDEX IF NOT EXISTS "Attempt_examId_studentId_status_idx"
  ON "Attempt"("examId", "studentId", "status");

CREATE INDEX IF NOT EXISTS "Attempt_status_expiresAt_idx"
  ON "Attempt"("status", "expiresAt");

CREATE INDEX IF NOT EXISTS "AccessLog_action_ipAddress_createdAt_idx"
  ON "AccessLog"("action", "ipAddress", "createdAt");
