import { z } from "zod";

import { LANDED_COST_ALLOCATIONS, LANDED_COST_KINDS } from "../domain/entities/landed-costs.js";

/** Forme d'un frais d'approche ; le montant se refuse dans les mots de l'agrégat. */
export const addLandedCostSchema = z.strictObject({
  kind: z.enum(LANDED_COST_KINDS),
  amountCents: z.number(),
  invoiceReference: z.string().nullable(),
  /** À la valeur par défaut : la douane et l'assurance se calculent sur elle. */
  allocation: z.enum(LANDED_COST_ALLOCATIONS).default("value"),
});
export type AddLandedCostBody = z.infer<typeof addLandedCostSchema>;

export const reverseLandedCostSchema = z.strictObject({ reason: z.string() });
export type ReverseLandedCostBody = z.infer<typeof reverseLandedCostSchema>;
