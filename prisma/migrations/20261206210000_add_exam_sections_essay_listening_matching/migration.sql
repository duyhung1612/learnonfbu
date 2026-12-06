-- CreateEnum
CREATE TYPE "ExamSectionType" AS ENUM ('MULTIPLE_CHOICE', 'ESSAY', 'LISTENING', 'MATCHING');

-- CreateEnum
CREATE TYPE "EssaySubtype" AS ENUM ('EN_TO_VI', 'VI_TO_EN', 'SENTENCE_REWRITE');

-- CreateEnum
CREATE TYPE "EssayGradingStatus" AS ENUM ('AUTO_GRADED', 'NEEDS_TEACHER_REVIEW', 'TEACHER_FINALIZED');

-- AlterTable
ALTER TABLE "Question"
  ADD COLUMN "sectionId" TEXT,
  ADD COLUMN "questionType" "ExamSectionType" NOT NULL DEFAULT 'MULTIPLE_CHOICE',
  ADD COLUMN "essaySubtype" "EssaySubtype",
  ADD COLUMN "essayPromptHint" TEXT,
  ADD COLUMN "essaySampleAnswer" TEXT,
  ADD COLUMN "essayAcceptableAnswers" JSONB,
  ADD COLUMN "matchingPairs" JSONB,
  ADD COLUMN "audioFileName" TEXT,
  ADD COLUMN "audioFileKey" TEXT,
  ADD COLUMN "audioFileSize" INTEGER,
  ADD COLUMN "audioMimeType" TEXT,
  ALTER COLUMN "correctOptionLabel" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Attempt"
  ADD COLUMN "sectionScores" JSONB,
  ADD COLUMN "essayGradingStatus" "EssayGradingStatus";

-- AlterTable
ALTER TABLE "AttemptAnswer"
  ADD COLUMN "textAnswer" TEXT,
  ADD COLUMN "matchingAnswers" JSONB,
  ADD COLUMN "autoScoreRatio" DOUBLE PRECISION,
  ADD COLUMN "manualScoreRatio" DOUBLE PRECISION,
  ADD COLUMN "essayStatus" "EssayGradingStatus",
  ADD COLUMN "teacherFeedback" TEXT,
  ADD COLUMN "gradedAt" TIMESTAMP(3),
  ADD COLUMN "gradedById" TEXT;

-- CreateTable
CREATE TABLE "ExamSection" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "type" "ExamSectionType" NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT,
    "orderIndex" INTEGER NOT NULL,
    "points" DOUBLE PRECISION NOT NULL DEFAULT 10,

    CONSTRAINT "ExamSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttemptAudioPlay" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "audioKey" TEXT NOT NULL,
    "playCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AttemptAudioPlay_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExamSection_examId_orderIndex_idx" ON "ExamSection"("examId", "orderIndex");

-- CreateIndex
CREATE UNIQUE INDEX "ExamSection_examId_type_key" ON "ExamSection"("examId", "type");

-- CreateIndex
CREATE INDEX "Question_sectionId_idx" ON "Question"("sectionId");

-- CreateIndex
CREATE INDEX "AttemptAudioPlay_attemptId_idx" ON "AttemptAudioPlay"("attemptId");

-- CreateIndex
CREATE UNIQUE INDEX "AttemptAudioPlay_attemptId_audioKey_key" ON "AttemptAudioPlay"("attemptId", "audioKey");

-- AddForeignKey
ALTER TABLE "ExamSection" ADD CONSTRAINT "ExamSection_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "ExamSection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttemptAudioPlay" ADD CONSTRAINT "AttemptAudioPlay_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
