-- Allow multiple students in the same class to enter the same studentOrder (STT)
-- Keep user-entered STT verbatim without blocking duplicates.
DROP INDEX IF EXISTS "ClassEnrollment_classId_studentOrder_key";
CREATE INDEX IF NOT EXISTS "ClassEnrollment_classId_studentOrder_idx" ON "ClassEnrollment"("classId", "studentOrder");
