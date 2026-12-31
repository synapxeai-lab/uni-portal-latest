-- A batch can belong to one program and have its own dates (2027-ABS-01).
-- Rows without a program are the older batches every program shares.
ALTER TABLE "Batch"
  ADD COLUMN "departmentId" INTEGER,
  ADD COLUMN "startsOn" DATE,
  ADD COLUMN "endsOn" DATE;
ALTER TABLE "Batch" ADD CONSTRAINT "Batch_departmentId_fkey"
  FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "Batch_departmentId_startsOn_idx" ON "Batch"("departmentId", "startsOn");

-- The last number given out per year and program code, so none is used twice.
CREATE TABLE "BatchCounter" (
  "prefix" TEXT NOT NULL,
  "last" INTEGER NOT NULL,
  CONSTRAINT "BatchCounter_pkey" PRIMARY KEY ("prefix")
);

-- Dates now belong to the batch: a program that already has some gets them as its first batch.
CREATE TEMP TABLE first_batch AS
  SELECT "id", "startsOn", "endsOn", EXTRACT(YEAR FROM "startsOn")::int AS year,
    EXTRACT(YEAR FROM "startsOn")::int || '-' || trim(BOTH '-' FROM regexp_replace(upper("code"), '[^A-Z0-9]+', '-', 'g')) AS prefix
  FROM "Department" WHERE "startsOn" IS NOT NULL AND "endsOn" IS NOT NULL;
INSERT INTO "Batch" ("name", "year", "departmentId", "startsOn", "endsOn")
  SELECT prefix || '-01', year, "id", "startsOn", "endsOn" FROM first_batch;
INSERT INTO "Section" ("label", "batch", "departmentId", "updatedAt")
  SELECT 'A', prefix || '-01', "id", now() FROM first_batch;
INSERT INTO "BatchCounter" ("prefix", "last") SELECT prefix, 1 FROM first_batch;
DROP TABLE first_batch;

ALTER TABLE "Department" DROP COLUMN "startsOn", DROP COLUMN "endsOn";
