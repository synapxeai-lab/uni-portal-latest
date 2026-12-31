import { describe, expect, it } from "vitest";

import { endOfDuration, formatDuration, suggestProgramCode } from "@portal/shared/academics/programs";

describe("program timeframe", () => {
  it.each([
    ["2027-01-04", 6, "WEEKS", "2027-02-14"],
    ["2027-01-01", 4, "MONTHS", "2027-04-30"],
    ["2027-01-15", 1, "MONTHS", "2027-02-14"],
    ["2027-01-31", 1, "MONTHS", "2027-02-28"],
    ["2028-01-31", 1, "MONTHS", "2028-02-29"],
    ["2027-09-01", 12, "MONTHS", "2028-08-31"],
  ] as const)("%s + %i %s ends %s", (start, count, unit, end) => {
    expect(endOfDuration(start, count, unit)).toBe(end);
  });

  it("words lengths and suggests codes", () => {
    expect([formatDuration(1, "MONTHS"), formatDuration(6, "WEEKS")]).toEqual(["1 month", "6 weeks"]);
    expect(suggestProgramCode("Level 2 Award in Barista Skills")).toBe("ABS");
    expect(suggestProgramCode("Level 3 Diploma in Tourism Management")).toBe("DTM");
  });
});
