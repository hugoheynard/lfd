import type {
  SetFolieEventFeaturedPayload,
  SetFolieEventSoldOutPayload,
  SetFolieEventPartnerLogosPayload,
  SetFolieEventSibilPayload,
} from "@lfd/backoffice-contracts";
import { z } from "zod";

import { seenVersionSchema } from "../../shared/http/programme-payloads.js";

export const sibilSchema = z.strictObject({
  version: seenVersionSchema,
  reportsToSibil: z.boolean(),
}) satisfies z.ZodType<SetFolieEventSibilPayload>;
export type SibilBody = z.infer<typeof sibilSchema>;

export const featuredSchema = z.strictObject({
  version: seenVersionSchema,
  featured: z.boolean(),
}) satisfies z.ZodType<SetFolieEventFeaturedPayload>;
export type FeaturedBody = z.infer<typeof featuredSchema>;

export const soldOutSchema = z.strictObject({
  version: seenVersionSchema,
  soldOut: z.boolean(),
}) satisfies z.ZodType<SetFolieEventSoldOutPayload>;
export type SoldOutBody = z.infer<typeof soldOutSchema>;

/** La forme seulement : le nombre, les noms et les sites se jugent au domaine. */
export const partnerLogosSchema = z.strictObject({
  version: seenVersionSchema,
  partnerLogos: z.array(
    z.strictObject({
      name: z.string(),
      logoUrl: z.string().nullable(),
      website: z.string().nullable(),
    }),
  ),
}) satisfies z.ZodType<SetFolieEventPartnerLogosPayload>;
export type PartnerLogosBody = z.infer<typeof partnerLogosSchema>;
