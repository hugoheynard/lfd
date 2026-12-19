import { z } from "zod";

import type { SelectionBuyer } from "../application/open-selection.js";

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
