import { z } from "zod";

/** Forme des corps du réassort ; les seuils se refusent dans le domaine. */

const SKUS_MAX = 200;
const sku = z.string().min(1);
const levels = { minimum: z.number(), target: z.number() };

export const rulesQuerySchema = z.strictObject({ locationId: z.string().min(1) });
export type RulesQuery = z.infer<typeof rulesQuerySchema>;

export const setRulesSchema = z.strictObject({
  locationId: z.string().min(1),
  lines: z
    .array(z.strictObject({ sku, ...levels }))
    .min(1)
    .max(SKUS_MAX),
});
export type SetRulesBody = z.infer<typeof setRulesSchema>;

export const setProductRulesSchema = z.strictObject({
  locationId: z.string().min(1),
  productId: z.string().min(1),
  ...levels,
});
export type SetProductRulesBody = z.infer<typeof setProductRulesSchema>;

export const withdrawRulesSchema = z.strictObject({
  locationId: z.string().min(1),
  skus: z.array(sku).min(1).max(SKUS_MAX),
});
export type WithdrawRulesBody = z.infer<typeof withdrawRulesSchema>;

export const draftReplenishmentSchema = z.strictObject({
  originLocationId: z.string().min(1),
  destinationLocationId: z.string().min(1),
});
export type DraftReplenishmentBody = z.infer<typeof draftReplenishmentSchema>;
