-- AlterTable
ALTER TABLE "Attempt" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedById" TEXT;

-- CreateIndex
CREATE INDEX "Attempt_deletedAt_idx" ON "Attempt"("deletedAt");

-- CreateIndex
CREATE INDEX "Attempt_examId_deletedAt_idx" ON "Attempt"("examId", "deletedAt");

-- CreateIndex
CREATE INDEX "Attempt_studentId_examId_deletedAt_idx" ON "Attempt"("studentId", "examId", "deletedAt");
