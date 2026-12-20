-- Already applied to production Supabase DB as version 20261220195221 (require_approval_workflow) on 2026-12-20 19:52:21 UTC (2026-12-21 02:52:21 +07).
-- Kept here so local migration history stays aligned with production.

ALTER TYPE "UserStatus" ADD VALUE IF NOT EXISTS 'REJECTED';

DO $$ BEGIN
  CREATE TYPE "EnrollmentApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "RegistrationSource" AS ENUM ('WEB_DIRECT', 'GOOGLE_FORM', 'ADMIN_CREATED', 'PAYMENT_ORDER', 'LEGACY');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "registrationSource" "RegistrationSource",
  ADD COLUMN IF NOT EXISTS "approvedById" TEXT,
  ADD COLUMN IF NOT EXISTS "rejectedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "rejectedById" TEXT,
  ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;

DO $$ BEGIN
  ALTER TABLE "User"
    ADD CONSTRAINT "User_approvedById_fkey"
    FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "User"
    ADD CONSTRAINT "User_rejectedById_fkey"
    FOREIGN KEY ("rejectedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "ClassEnrollment"
  ADD COLUMN IF NOT EXISTS "approvalStatus" "EnrollmentApprovalStatus" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN IF NOT EXISTS "requestSource" "RegistrationSource",
  ADD COLUMN IF NOT EXISTS "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "approvedById" TEXT,
  ADD COLUMN IF NOT EXISTS "rejectedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "rejectedById" TEXT,
  ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT,
  ADD COLUMN IF NOT EXISTS "requestName" TEXT,
  ADD COLUMN IF NOT EXISTS "requestEmail" TEXT,
  ADD COLUMN IF NOT EXISTS "requestPhone" TEXT,
  ADD COLUMN IF NOT EXISTS "requestMajor" TEXT,
  ADD COLUMN IF NOT EXISTS "requestNote" TEXT;

UPDATE "ClassEnrollment"
SET "requestedAt" = "createdAt",
    "approvedAt" = COALESCE("approvedAt", "createdAt")
WHERE "approvalStatus" = 'APPROVED' AND "approvedAt" IS NULL;

ALTER TABLE "ClassEnrollment" ALTER COLUMN "approvalStatus" SET DEFAULT 'PENDING';

DO $$ BEGIN
  ALTER TABLE "ClassEnrollment"
    ADD CONSTRAINT "ClassEnrollment_approvedById_fkey"
    FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "ClassEnrollment"
    ADD CONSTRAINT "ClassEnrollment_rejectedById_fkey"
    FOREIGN KEY ("rejectedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE INDEX IF NOT EXISTS "ClassEnrollment_approvalStatus_requestedAt_idx"
  ON "ClassEnrollment"("approvalStatus", "requestedAt");
CREATE INDEX IF NOT EXISTS "ClassEnrollment_studentId_approvalStatus_idx"
  ON "ClassEnrollment"("studentId", "approvalStatus");
CREATE INDEX IF NOT EXISTS "ClassEnrollment_classId_approvalStatus_idx"
  ON "ClassEnrollment"("classId", "approvalStatus");

ALTER TABLE "ClassMaterialOrder"
  ADD COLUMN IF NOT EXISTS "approvalStatus" "EnrollmentApprovalStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;

UPDATE "ClassMaterialOrder"
SET "approvalStatus" = 'APPROVED'
WHERE "status" = 'CONFIRMED';

UPDATE "ClassMaterialOrder"
SET "approvalStatus" = 'REJECTED'
WHERE "status" = 'CANCELLED';

CREATE INDEX IF NOT EXISTS "ClassMaterialOrder_approvalStatus_createdAt_idx"
  ON "ClassMaterialOrder"("approvalStatus", "createdAt");

UPDATE "User" SET "registrationSource" = 'ADMIN_CREATED' WHERE "role" IN ('ADMIN', 'TEACHER') AND "registrationSource" IS NULL;
UPDATE "User" u SET "registrationSource" = 'GOOGLE_FORM'
WHERE u."role" = 'STUDENT' AND u."registrationSource" IS NULL
  AND (
    EXISTS (SELECT 1 FROM "GoogleFormSubmissionLog" g WHERE g."createdUserId" = u.id OR (g.outcome = 'CREATED' AND UPPER(g.username) = UPPER(u.username)))
    OR EXISTS (SELECT 1 FROM "AccessLog" l WHERE l.action IN ('GOOGLE_FORM_AUTO_CREATE_USER', 'GOOGLE_FORM_RECOVERY_CREATE_USER') AND l.detail ILIKE '%(' || u.username || ')%')
  );
UPDATE "User" u SET "registrationSource" = 'PAYMENT_ORDER'
WHERE u."role" = 'STUDENT' AND u."registrationSource" IS NULL
  AND EXISTS (SELECT 1 FROM "ClassMaterialOrder" o WHERE o."userId" = u.id AND o."amountVnd" > 0 AND o."gatewayTxId" IS NOT NULL AND o."status" = 'CONFIRMED');
