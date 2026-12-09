-- Add optional bank-transfer bill screenshot metadata for student material orders
ALTER TABLE "ClassMaterialOrder"
  ADD COLUMN IF NOT EXISTS "billFileKey" TEXT,
  ADD COLUMN IF NOT EXISTS "billFileName" TEXT,
  ADD COLUMN IF NOT EXISTS "billMimeType" TEXT,
  ADD COLUMN IF NOT EXISTS "billUploadedAt" TIMESTAMP(3);
