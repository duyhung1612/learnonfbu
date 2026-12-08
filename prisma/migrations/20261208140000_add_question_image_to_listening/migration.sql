-- Add optional picture/image attachment metadata for listening & question illustrations
ALTER TABLE "Question"
  ADD COLUMN IF NOT EXISTS "imageFileName" TEXT,
  ADD COLUMN IF NOT EXISTS "imageFileKey" TEXT,
  ADD COLUMN IF NOT EXISTS "imageFileSize" INTEGER,
  ADD COLUMN IF NOT EXISTS "imageMimeType" TEXT;
