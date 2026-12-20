ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "needsSourceReview" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "sourceReviewReason" TEXT;

CREATE INDEX IF NOT EXISTS "User_needsSourceReview_role_idx"
  ON "User"("needsSourceReview", "role");

CREATE INDEX IF NOT EXISTS "User_status_createdAt_idx"
  ON "User"("status", "createdAt");

ALTER TABLE "ClassEnrollment"
  ADD COLUMN IF NOT EXISTS "needsSourceReview" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "sourceReviewReason" TEXT;

CREATE INDEX IF NOT EXISTS "ClassEnrollment_needsSourceReview_classId_idx"
  ON "ClassEnrollment"("needsSourceReview", "classId");

CREATE TABLE IF NOT EXISTS "DeletedRecordArchive" (
  "id" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "snapshot" JSONB NOT NULL,
  "deletedById" TEXT,
  "deletedByUsername" TEXT,
  "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "restoredAt" TIMESTAMP(3),
  "restoredById" TEXT,
  CONSTRAINT "DeletedRecordArchive_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "DeletedRecordArchive_entityType_deletedAt_idx"
  ON "DeletedRecordArchive"("entityType", "deletedAt");

CREATE INDEX IF NOT EXISTS "DeletedRecordArchive_restoredAt_idx"
  ON "DeletedRecordArchive"("restoredAt");

ALTER TABLE "DeletedRecordArchive" ENABLE ROW LEVEL SECURITY;
