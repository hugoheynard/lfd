import { z } from "zod";

import { seenVersionSchema } from "../../shared/http/programme-payloads.js";

/** La forme seulement : les refus de fond sont au domaine, dans ses mots. */
const details = {
  name: z.string(),
  address: z.strictObject({
    line1: z.string(),
    line2: z.string().default(""),
    postalCode: z.string(),
    city: z.string(),
    countryCode: z.string(),
  }),
  maxAttendance: z.number(),
};

export const declareVenueSchema = z.strictObject({ legalEntityId: z.string().min(1), ...details });
export type DeclareVenueBody = z.infer<typeof declareVenueSchema>;

export const correctVenueSchema = z.strictObject({ version: seenVersionSchema, ...details });
export type CorrectVenueBody = z.infer<typeof correctVenueSchema>;
