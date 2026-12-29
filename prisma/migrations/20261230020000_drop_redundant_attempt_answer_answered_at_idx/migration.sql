-- Drop redundant AttemptAnswer(attemptId, answeredAt) index already covered by
-- AttemptAnswer_attemptId_answeredAt_isCorrect_idx and AttemptAnswer_attemptId_questionId_key
DROP INDEX IF EXISTS "AttemptAnswer_attemptId_answeredAt_idx";
