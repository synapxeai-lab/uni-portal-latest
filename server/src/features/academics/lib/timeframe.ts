import { z } from "zod";

import { DURATION_UNITS, MAX_DURATION } from "@portal/shared/academics/programs";

const RANGE = `Timeframe must be a whole number from 1 to ${MAX_DURATION}`;

/** How long a program takes, e.g. 6 weeks. */
export const timeframeFields = {
  durationCount: z.number({ error: "Timeframe is required" }).int(RANGE).min(1, RANGE).max(MAX_DURATION, RANGE),
  durationUnit: z.enum(DURATION_UNITS, { error: "Choose weeks or months" }),
};
