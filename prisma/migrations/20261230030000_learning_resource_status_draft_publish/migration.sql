-- Add DRAFT / PUBLISHED / CLOSED status and publishedAt to LearningResource
DO $$
BEGIN
  CREATE TYPE "LearningResourceStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CLOSED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "LearningResource"
  ADD COLUMN IF NOT EXISTS "status" "LearningResourceStatus" NOT NULL DEFAULT 'PUBLISHED',
  ADD COLUMN IF NOT EXISTS "publishedAt" TIMESTAMP(3);

-- Backfill existing rows cleanly: open -> PUBLISHED, closed -> CLOSED
UPDATE "LearningResource"
SET
  "status" = CASE
    WHEN "isOpen" = TRUE THEN 'PUBLISHED'::"LearningResourceStatus"
    ELSE 'CLOSED'::"LearningResourceStatus"
  END,
  "publishedAt" = CASE
    WHEN "isOpen" = TRUE AND "publishedAt" IS NULL THEN "createdAt"
    ELSE "publishedAt"
  END
WHERE "publishedAt" IS NULL;

CREATE INDEX IF NOT EXISTS "LearningResource_classId_deletedAt_status_isOpen_sortOrder_idx"
  ON "LearningResource"("classId", "deletedAt", "status", "isOpen", "sortOrder");
