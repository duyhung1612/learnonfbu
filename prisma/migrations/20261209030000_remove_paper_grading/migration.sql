-- Remove paper exam grading columns and enum as requested
ALTER TABLE "Attempt"
  DROP COLUMN IF EXISTS "source",
  DROP COLUMN IF EXISTS "paperSheetFileName",
  DROP COLUMN IF EXISTS "paperAiSummary";

DROP TYPE IF EXISTS "AttemptSource";
