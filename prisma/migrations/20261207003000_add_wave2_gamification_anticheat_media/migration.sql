-- CreateEnum
CREATE TYPE "DiligenceSource" AS ENUM ('PRACTICE', 'EXAM', 'ON_TIME', 'REVIEW', 'BUG_REPORT', 'STREAK_BONUS');

-- CreateEnum
CREATE TYPE "FeedbackCategory" AS ENUM ('GENERAL', 'QUESTION_BUG');

-- CreateEnum
CREATE TYPE "FeedbackStatus" AS ENUM ('NEW', 'IN_PROGRESS', 'RESOLVED', 'EXPLAINED', 'REJECTED');

-- CreateEnum
CREATE TYPE "MediaKind" AS ENUM ('SONG', 'MOVIE', 'SHADOWING');

-- CreateEnum
CREATE TYPE "MediaLevel" AS ENUM ('BEGINNER', 'INTERMEDIATE', 'ADVANCED');

-- CreateEnum
CREATE TYPE "MediaApprovalStatus" AS ENUM ('APPROVED', 'PENDING', 'REJECTED');

-- AlterTable
ALTER TABLE "User"
  ADD COLUMN "avatarUrl" TEXT,
  ADD COLUMN "isPremium" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "currentStreak" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "longestStreak" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastStudyDate" TEXT;

-- AlterTable
ALTER TABLE "Exam"
  ADD COLUMN "language" TEXT NOT NULL DEFAULT 'Tiếng Anh',
  ADD COLUMN "antiCheatMode" TEXT NOT NULL DEFAULT 'WARN_ONLY',
  ADD COLUMN "blockCopyPaste" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Attempt"
  ADD COLUMN "tabSwitchCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "tabSwitchLogs" JSONB,
  ADD COLUMN "antiCheatFlags" JSONB;

-- CreateIndex
CREATE INDEX "Exam_language_idx" ON "Exam"("language");

-- CreateTable
CREATE TABLE "DiligenceLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "source" "DiligenceSource" NOT NULL,
    "points" INTEGER NOT NULL,
    "refId" TEXT,
    "note" TEXT,
    "dateKey" TEXT NOT NULL,
    "monthKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiligenceLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppSetting" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "top1BonusPoints" DOUBLE PRECISION NOT NULL DEFAULT 5,
    "top2BonusPoints" DOUBLE PRECISION NOT NULL DEFAULT 3,
    "top3BonusPoints" DOUBLE PRECISION NOT NULL DEFAULT 2,
    "teacherNote" TEXT,
    "premiumEnabled" BOOLEAN NOT NULL DEFAULT false,
    "freeStudentMaxScore" DOUBLE PRECISION NOT NULL DEFAULT 8,
    "freeTeacherMaxUploadsPerDay" INTEGER NOT NULL DEFAULT 5,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MonthlyAward" (
    "id" TEXT NOT NULL,
    "monthKey" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "diligencePoints" INTEGER NOT NULL,
    "bonusPoints" DOUBLE PRECISION NOT NULL,
    "awardedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MonthlyAward_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedbackReport" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "category" "FeedbackCategory" NOT NULL DEFAULT 'GENERAL',
    "status" "FeedbackStatus" NOT NULL DEFAULT 'NEW',
    "pageUrl" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "examId" TEXT,
    "questionId" TEXT,
    "attemptId" TEXT,
    "questionSnapshot" JSONB,
    "teacherReply" TEXT,
    "repliedById" TEXT,
    "repliedAt" TIMESTAMP(3),
    "bonusAwarded" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeedbackReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReviewCard" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'Tiếng Anh',
    "repetition" INTEGER NOT NULL DEFAULT 0,
    "intervalDays" INTEGER NOT NULL DEFAULT 1,
    "nextReviewAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastReviewedAt" TIMESTAMP(3),
    "lastResultCorrect" BOOLEAN,
    "reviewCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaResource" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" "MediaKind" NOT NULL DEFAULT 'SONG',
    "level" "MediaLevel" NOT NULL DEFAULT 'BEGINNER',
    "language" TEXT NOT NULL DEFAULT 'Tiếng Anh',
    "externalUrl" TEXT NOT NULL,
    "description" TEXT,
    "lyricsOrNotes" TEXT,
    "createdById" TEXT NOT NULL,
    "approvalStatus" "MediaApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "approvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaResource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaPracticeLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "completedSteps" JSONB,
    "ownSentence" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaPracticeLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DiligenceLog_userId_dateKey_idx" ON "DiligenceLog"("userId", "dateKey");
CREATE INDEX "DiligenceLog_userId_monthKey_source_idx" ON "DiligenceLog"("userId", "monthKey", "source");
CREATE INDEX "DiligenceLog_dateKey_idx" ON "DiligenceLog"("dateKey");
CREATE INDEX "MonthlyAward_userId_idx" ON "MonthlyAward"("userId");
CREATE UNIQUE INDEX "MonthlyAward_monthKey_rank_key" ON "MonthlyAward"("monthKey", "rank");
CREATE INDEX "FeedbackReport_userId_idx" ON "FeedbackReport"("userId");
CREATE INDEX "FeedbackReport_status_idx" ON "FeedbackReport"("status");
CREATE INDEX "FeedbackReport_category_idx" ON "FeedbackReport"("category");
CREATE INDEX "ReviewCard_userId_nextReviewAt_idx" ON "ReviewCard"("userId", "nextReviewAt");
CREATE UNIQUE INDEX "ReviewCard_userId_questionId_key" ON "ReviewCard"("userId", "questionId");
CREATE INDEX "MediaResource_approvalStatus_idx" ON "MediaResource"("approvalStatus");
CREATE INDEX "MediaResource_level_kind_idx" ON "MediaResource"("level", "kind");
CREATE UNIQUE INDEX "MediaPracticeLog_userId_mediaId_key" ON "MediaPracticeLog"("userId", "mediaId");

-- AddForeignKey
ALTER TABLE "DiligenceLog" ADD CONSTRAINT "DiligenceLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MonthlyAward" ADD CONSTRAINT "MonthlyAward_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeedbackReport" ADD CONSTRAINT "FeedbackReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeedbackReport" ADD CONSTRAINT "FeedbackReport_repliedById_fkey" FOREIGN KEY ("repliedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FeedbackReport" ADD CONSTRAINT "FeedbackReport_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FeedbackReport" ADD CONSTRAINT "FeedbackReport_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FeedbackReport" ADD CONSTRAINT "FeedbackReport_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ReviewCard" ADD CONSTRAINT "ReviewCard_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReviewCard" ADD CONSTRAINT "ReviewCard_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReviewCard" ADD CONSTRAINT "ReviewCard_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MediaResource" ADD CONSTRAINT "MediaResource_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MediaResource" ADD CONSTRAINT "MediaResource_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MediaPracticeLog" ADD CONSTRAINT "MediaPracticeLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MediaPracticeLog" ADD CONSTRAINT "MediaPracticeLog_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "MediaResource"("id") ON DELETE CASCADE ON UPDATE CASCADE;
