-- Thêm tính năng tráo câu/đáp án chỉ dành cho Premium, đánh dấu câu chưa chắc và biệt danh sinh viên

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "nickname" TEXT,
  ADD COLUMN IF NOT EXISTS "nicknameUpdatedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "nicknameColor" TEXT,
  ADD COLUMN IF NOT EXISTS "nicknameSparkle" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "nicknameIcon" TEXT,
  ADD COLUMN IF NOT EXISTS "preferredShuffleQuestions" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "preferredShuffleChoices" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Exam"
  ADD COLUMN IF NOT EXISTS "allowPremiumShuffle" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Attempt"
  ADD COLUMN IF NOT EXISTS "originalQuestionOrder" JSONB,
  ADD COLUMN IF NOT EXISTS "originalChoiceOrders" JSONB,
  ADD COLUMN IF NOT EXISTS "shuffleQuestionsApplied" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "shuffleChoicesApplied" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "unsureQuestionIds" JSONB;

ALTER TABLE "ReviewCard"
  ADD COLUMN IF NOT EXISTS "isUnsure" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "ReviewCard_userId_isUnsure_idx"
  ON "ReviewCard"("userId", "isUnsure");

CREATE INDEX IF NOT EXISTS "ReviewCard_userId_lastResultCorrect_idx"
  ON "ReviewCard"("userId", "lastResultCorrect");

