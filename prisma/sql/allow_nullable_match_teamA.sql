-- Allow TBD slots in double-elimination playoff brackets before upstream matches finish.
ALTER TABLE "matches" ALTER COLUMN "teamAId" DROP NOT NULL;
