-- Add optional academic major field for students/teachers and index phone lookup
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "major" TEXT;
CREATE INDEX IF NOT EXISTS "User_phone_idx" ON "User"("phone");
