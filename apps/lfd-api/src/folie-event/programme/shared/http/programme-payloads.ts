import { z } from "zod";

import { idFilter } from "../../../../platform/shared/http/query-filters.js";

/** La forme commune aux corps et aux filtres du programme. Les règles sont au domaine. */
export const localizedInputSchema = z.strictObject({
  fr: z.string().optional(),
  en: z.string().optional(),
});

/** La version que l'écran montrait. */
export const seenVersionSchema = z.number().int().min(1);

export const transitionSchema = z.strictObject({ version: seenVersionSchema });
export type TransitionBody = z.infer<typeof transitionSchema>;

export const programmeListSchema = z.strictObject({
  status: z.enum(["active", "archived"]).default("active"),
  legalEntityId: idFilter.optional(),
});
export type ProgrammeListFilters = z.infer<typeof programmeListSchema>;
