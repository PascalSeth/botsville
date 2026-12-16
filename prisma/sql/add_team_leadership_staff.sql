-- Non-destructive additive migration: adds Vice Captain, Coach, and Assistant Coach to teams.
-- Existing rows are untouched (all new columns default to NULL).

ALTER TABLE "teams"
  ADD COLUMN IF NOT EXISTS "viceCaptainId" TEXT,
  ADD COLUMN IF NOT EXISTS "coachId" TEXT,
  ADD COLUMN IF NOT EXISTS "assistantCoachId" TEXT;

CREATE INDEX IF NOT EXISTS "teams_captainId_idx" ON "teams"("captainId");
CREATE INDEX IF NOT EXISTS "teams_viceCaptainId_idx" ON "teams"("viceCaptainId");
CREATE INDEX IF NOT EXISTS "teams_coachId_idx" ON "teams"("coachId");
CREATE INDEX IF NOT EXISTS "teams_assistantCoachId_idx" ON "teams"("assistantCoachId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'teams_viceCaptainId_fkey') THEN
    ALTER TABLE "teams"
      ADD CONSTRAINT "teams_viceCaptainId_fkey"
      FOREIGN KEY ("viceCaptainId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'teams_coachId_fkey') THEN
    ALTER TABLE "teams"
      ADD CONSTRAINT "teams_coachId_fkey"
      FOREIGN KEY ("coachId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'teams_assistantCoachId_fkey') THEN
    ALTER TABLE "teams"
      ADD CONSTRAINT "teams_assistantCoachId_fkey"
      FOREIGN KEY ("assistantCoachId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
