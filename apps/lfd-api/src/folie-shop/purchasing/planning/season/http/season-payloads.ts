import { z } from "zod";

/** Forme des corps des saisons ; codes, dates et quantités se refusent dans le domaine. */

export const seasonSchema = z.strictObject({
  code: z.string(),
  buyingFrom: z.string(),
  buyingTo: z.string(),
  salesFrom: z.string(),
  salesTo: z.string(),
});
export type SeasonBody = z.infer<typeof seasonSchema>;

export const seasonProductSchema = z.strictObject({
  carryOver: z.boolean(),
  targetPieces: z.number().nullable(),
  referenceProductIds: z.array(z.string().min(1)),
});
export type SeasonProductBody = z.infer<typeof seasonProductSchema>;

export const seasonStatusQuerySchema = z.strictObject({
  status: z.enum(["active", "archived"]).default("active"),
});
export type SeasonStatusQuery = z.infer<typeof seasonStatusQuerySchema>;
