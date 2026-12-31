-- Each batch of a program has its own registration. Its "semester" is the
-- batch's name (2027-ABS-01); without a batch it is a term every program shares.
ALTER TABLE "Registration" ADD COLUMN "batchId" INTEGER;
ALTER TABLE "Registration" ADD CONSTRAINT "Registration_batchId_fkey"
  FOREIGN KEY ("batchId") REFERENCES "Batch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE UNIQUE INDEX "Registration_batchId_key" ON "Registration"("batchId");

-- Batches added before this: open until they start, but for at least a week.
INSERT INTO "Registration" ("semester", "year", "startDate", "endDate", "semesterStart", "semesterEnd", "batchId", "updatedAt")
  SELECT "name", "year", now(), LEAST("endsOn", GREATEST("startsOn", current_date + 7)),
    "startsOn", "endsOn", "id", now()
  FROM "Batch" WHERE "departmentId" IS NOT NULL;
