-- Wave 4: Audit Fixes (Essay grading history, ClassDepartureLog, DiligenceLog schema unique index, Media quiz rate limiting)

-- 1. Attempt: Add essayGradingHistory audit log
ALTER TABLE "Attempt"
  ADD COLUMN IF NOT EXISTS "essayGradingHistory" JSONB;

-- 2. MediaPracticeLog: Track quiz attempt count & cooldown
ALTER TABLE "MediaPracticeLog"
  ADD COLUMN IF NOT EXISTS "quizAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lastQuizAttemptAt" TIMESTAMP(3);

-- 3. ClassDepartureLog: Audit table for students removed/left a class ("Đã rời lớp")
CREATE TABLE IF NOT EXISTS "ClassDepartureLog" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "studentOrder" INTEGER,
    "attemptsCount" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT,
    "removedById" TEXT,
    "leftAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassDepartureLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ClassDepartureLog_classId_leftAt_idx"
  ON "ClassDepartureLog"("classId", "leftAt");
CREATE INDEX IF NOT EXISTS "ClassDepartureLog_studentId_leftAt_idx"
  ON "ClassDepartureLog"("studentId", "leftAt");

DO $$ BEGIN
  ALTER TABLE "ClassDepartureLog"
    ADD CONSTRAINT "ClassDepartureLog_classId_fkey"
    FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ClassDepartureLog"
    ADD CONSTRAINT "ClassDepartureLog_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ClassDepartureLog"
    ADD CONSTRAINT "ClassDepartureLog_removedById_fkey"
    FOREIGN KEY ("removedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 4. DiligenceLog: Align DB unique index with Prisma @@unique([userId, source, refId])
-- Note: In PostgreSQL, standard UNIQUE INDEX allows multiple rows where "refId" IS NULL while enforcing uniqueness for non-null "refId".
DELETE FROM "DiligenceLog" a
USING "DiligenceLog" b
WHERE a.ctid < b.ctid
  AND a."refId" IS NOT NULL
  AND a."userId" = b."userId"
  AND a."source" = b."source"
  AND a."refId" = b."refId";

DROP INDEX IF EXISTS "DiligenceLog_userId_source_refId_unique_idx";
CREATE UNIQUE INDEX IF NOT EXISTS "DiligenceLog_userId_source_refId_key"
  ON "DiligenceLog"("userId", "source", "refId");
