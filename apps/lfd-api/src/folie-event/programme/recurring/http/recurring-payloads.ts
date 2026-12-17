import { z } from "zod";

import { idFilter } from "../../../../platform/shared/http/query-filters.js";
import { localizedInputSchema, seenVersionSchema } from "../../shared/http/programme-payloads.js";

/** La forme seulement : les refus de fond sont au domaine, dans ses mots. */
export const recurringListSchema = z.strictObject({ legalEntityId: idFilter.optional() });
export type RecurringListQuery = z.infer<typeof recurringListSchema>;

export const declareRecurringEventSchema = z.strictObject({
  legalEntityId: z.string().min(1),
  title: localizedInputSchema,
  venueId: z.string().min(1),
  startsOn: z.iso.date(),
  endsOn: z.iso.date(),
  everyWeeks: z.number(),
  startTime: z.string(),
  durationMinutes: z.number(),
  doorsMinutesBefore: z.number(),
  capacity: z.number(),
  opensMinutesBefore: z.number().nullable(),
  themeIds: z.array(z.string().min(1)),
  ticketTypes: z.array(
    z.strictObject({
      name: localizedInputSchema,
      priceCents: z.number(),
      quota: z.number().nullable(),
      maxPerOrder: z.number(),
      salesOpenMinutesBefore: z.number().nullable(),
      salesCloseMinutesBefore: z.number().nullable(),
    }),
  ),
});
export type DeclareRecurringEventBody = z.infer<typeof declareRecurringEventSchema>;

export const skipDaySchema = z.strictObject({
  version: seenVersionSchema,
  evenIfEdited: z.boolean().default(false),
});
export type SkipDayBody = z.infer<typeof skipDaySchema>;

export const dayThemeSchema = skipDaySchema.extend({ themeId: z.string().min(1).nullable() });
export type DayThemeBody = z.infer<typeof dayThemeSchema>;
