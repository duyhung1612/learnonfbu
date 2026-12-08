-- Add ClassMaterial, ClassMaterialOrder, and class material bundle settings

DO $$ BEGIN
  CREATE TYPE "MaterialKind" AS ENUM ('DOCUMENT', 'SLIDE', 'AUDIO', 'VIDEO', 'PRACTICE_PACK', 'OTHER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "MaterialOrderStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Class"
  ADD COLUMN IF NOT EXISTS "materialPurchaseEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "materialPrice" INTEGER,
  ADD COLUMN IF NOT EXISTS "materialPaymentNote" TEXT;

CREATE TABLE IF NOT EXISTS "ClassMaterial" (
  "id" TEXT NOT NULL,
  "classId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "kind" "MaterialKind" NOT NULL DEFAULT 'DOCUMENT',
  "formatLabel" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isVisible" BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ClassMaterial_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ClassMaterial_classId_sortOrder_idx"
  ON "ClassMaterial"("classId", "sortOrder");

DO $$ BEGIN
  ALTER TABLE "ClassMaterial"
    ADD CONSTRAINT "ClassMaterial_classId_fkey"
    FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ClassMaterial"
    ADD CONSTRAINT "ClassMaterial_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "ClassMaterialOrder" (
  "id" TEXT NOT NULL,
  "orderCode" TEXT NOT NULL,
  "classId" TEXT NOT NULL,
  "userId" TEXT,
  "buyerName" TEXT NOT NULL,
  "buyerContact" TEXT NOT NULL,
  "studentCode" TEXT,
  "note" TEXT,
  "amountVnd" INTEGER,
  "status" "MaterialOrderStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ClassMaterialOrder_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ClassMaterialOrder_orderCode_key"
  ON "ClassMaterialOrder"("orderCode");
CREATE INDEX IF NOT EXISTS "ClassMaterialOrder_classId_createdAt_idx"
  ON "ClassMaterialOrder"("classId", "createdAt");
CREATE INDEX IF NOT EXISTS "ClassMaterialOrder_status_createdAt_idx"
  ON "ClassMaterialOrder"("status", "createdAt");

DO $$ BEGIN
  ALTER TABLE "ClassMaterialOrder"
    ADD CONSTRAINT "ClassMaterialOrder_classId_fkey"
    FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ClassMaterialOrder"
    ADD CONSTRAINT "ClassMaterialOrder_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
