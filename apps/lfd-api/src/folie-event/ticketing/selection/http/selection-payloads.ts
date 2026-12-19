import { z } from "zod";

import type { SelectionBuyer } from "../application/open-selection.js";
import type { BillingDetailsInput } from "../domain/billing-details.js";

/**
 * La forme seulement : un nom vide, une adresse illisible, un tarif fermé ou
 * plus que le maximum se refusent au domaine, dans ses mots.
 */
export const openSelectionSchema = z.strictObject({
  eventSlug: z.string().min(1).max(200),
  email: z.string().max(320),
  name: z.string().max(400),
  language: z.enum(["fr", "en"]),
}) satisfies z.ZodType<SelectionBuyer & { readonly eventSlug: string }>;

export type OpenSelectionPayload = z.infer<typeof openSelectionSchema>;

export const holdSeatsSchema = z.strictObject({
  sessionId: z.string().min(1),
  lines: z
    .array(z.strictObject({ ticketTypeId: z.string().min(1), count: z.number().int().min(1) }))
    .min(1)
    .max(30),
});

export type HoldSeatsPayload = z.infer<typeof holdSeatsSchema>;

/** Les lettres telles que tapées : la casse et les espaces autour ne comptent pas. */
export const applyPromoCodeSchema = z.strictObject({ code: z.string().min(1).max(64) });

export type ApplyPromoCodePayload = z.infer<typeof applyPromoCodeSchema>;

/**
 * L'adresse de facturation, la forme seulement : un champ vide, un pays mal
 * écrit ou un SIREN sans raison sociale se refusent au domaine
 * (`BillingDetails`), dans ses mots.
 */
export const giveBillingSchema = z.strictObject({
  line1: z.string().max(400),
  line2: z.string().max(400).nullable().optional(),
  postalCode: z.string().max(64),
  city: z.string().max(400),
  countryCode: z.string().max(8),
  companyName: z.string().max(400).nullable().optional(),
  siren: z.string().max(64).nullable().optional(),
  vatNumber: z.string().max(64).nullable().optional(),
}) satisfies z.ZodType<BillingDetailsInput>;

export type GiveBillingPayload = z.infer<typeof giveBillingSchema>;
