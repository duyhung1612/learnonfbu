-- Add READING as the 5th ExamSectionType and optional readingPassage column on Question
ALTER TYPE "ExamSectionType" ADD VALUE IF NOT EXISTS 'READING';

ALTER TABLE "Question"
  ADD COLUMN IF NOT EXISTS "readingPassage" TEXT;
