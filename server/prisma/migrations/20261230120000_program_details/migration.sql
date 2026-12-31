-- A program's kind, usual length, and dates.
CREATE TYPE "ProgramType" AS ENUM ('AWARD', 'CERTIFICATE', 'DIPLOMA');
CREATE TYPE "DurationUnit" AS ENUM ('WEEKS', 'MONTHS');

ALTER TABLE "Department"
  ADD COLUMN "type" "ProgramType",
  ADD COLUMN "durationCount" INTEGER,
  ADD COLUMN "durationUnit" "DurationUnit",
  ADD COLUMN "startsOn" DATE,
  ADD COLUMN "endsOn" DATE;

-- Existing programs say their kind in their name, e.g. "Level 2 Award in Barista Skills".
UPDATE "Department" SET "type" = CASE
  WHEN "name" ~* '\maward\M' THEN 'AWARD'::"ProgramType"
  WHEN "name" ~* '\mcertificate\M' THEN 'CERTIFICATE'::"ProgramType"
  WHEN "name" ~* '\mdiploma\M' THEN 'DIPLOMA'::"ProgramType"
END;
