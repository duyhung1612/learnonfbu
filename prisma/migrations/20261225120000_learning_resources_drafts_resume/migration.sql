-- CreateEnum
CREATE TYPE "LearningResourceKind" AS ENUM ('PPTX_LECTURE', 'XLSX_PRACTICE');

-- AlterTable
ALTER TABLE "Attempt" ADD COLUMN IF NOT EXISTS "lastQuestionId" TEXT;

-- CreateTable
CREATE TABLE "LearningResource" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "kind" "LearningResourceKind" NOT NULL,
    "title" TEXT NOT NULL,
    "chapter" TEXT,
    "description" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isOpen" BOOLEAN NOT NULL DEFAULT true,
    "maxViews" INTEGER,
    "maxViewDurationMinutes" INTEGER,
    "sourceFileName" TEXT NOT NULL,
    "sourceFileKey" TEXT NOT NULL,
    "sourceFileSize" INTEGER NOT NULL,
    "sourceMimeType" TEXT,
    "renderedContent" JSONB NOT NULL,
    "renderedItemCount" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearningResource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearningResourceView" (
    "id" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "totalDurationSeconds" INTEGER NOT NULL DEFAULT 0,
    "lastItemIndex" INTEGER NOT NULL DEFAULT 0,
    "lastItemLabel" TEXT,
    "maxItemReached" INTEGER NOT NULL DEFAULT 0,
    "currentSessionId" TEXT,
    "currentSessionStartedAt" TIMESTAMP(3),
    "currentSessionSeconds" INTEGER NOT NULL DEFAULT 0,
    "lastViewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearningResourceView_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamUploadDraft" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "currentStep" INTEGER NOT NULL DEFAULT 2,
    "sourceFileName" TEXT,
    "sourceFileType" TEXT,
    "sourceFileKey" TEXT,
    "sourceFileSize" INTEGER,
    "questionCount" INTEGER NOT NULL DEFAULT 0,
    "payload" JSONB NOT NULL,
    "publishedExamId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExamUploadDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LearningResource_classId_deletedAt_isOpen_sortOrder_idx" ON "LearningResource"("classId", "deletedAt", "isOpen", "sortOrder");

-- CreateIndex
CREATE INDEX "LearningResource_creatorId_deletedAt_idx" ON "LearningResource"("creatorId", "deletedAt");

-- CreateIndex
CREATE INDEX "LearningResourceView_resourceId_lastViewedAt_idx" ON "LearningResourceView"("resourceId", "lastViewedAt");

-- CreateIndex
CREATE INDEX "LearningResourceView_studentId_lastViewedAt_idx" ON "LearningResourceView"("studentId", "lastViewedAt");

-- CreateIndex
CREATE UNIQUE INDEX "LearningResourceView_resourceId_studentId_key" ON "LearningResourceView"("resourceId", "studentId");

-- CreateIndex
CREATE INDEX "ExamUploadDraft_teacherId_updatedAt_idx" ON "ExamUploadDraft"("teacherId", "updatedAt");

-- CreateIndex
CREATE INDEX "ExamUploadDraft_publishedExamId_idx" ON "ExamUploadDraft"("publishedExamId");

-- AddForeignKey
ALTER TABLE "LearningResource" ADD CONSTRAINT "LearningResource_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningResource" ADD CONSTRAINT "LearningResource_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningResourceView" ADD CONSTRAINT "LearningResourceView_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "LearningResource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningResourceView" ADD CONSTRAINT "LearningResourceView_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamUploadDraft" ADD CONSTRAINT "ExamUploadDraft_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
