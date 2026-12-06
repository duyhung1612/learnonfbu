-- AlterTable
ALTER TABLE "ClassEnrollment" ADD COLUMN     "studentOrder" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "ClassEnrollment_classId_studentOrder_key" ON "ClassEnrollment"("classId", "studentOrder");
