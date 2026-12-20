-- Partial covering index for student 7-day retention & weak-area aggregations (Index-Only Scan)
CREATE INDEX IF NOT EXISTS "AttemptAnswer_attemptId_answeredAt_isCorrect_idx"
  ON "AttemptAnswer"("attemptId", "answeredAt", "isCorrect")
  WHERE "isCorrect" IS NOT NULL;
