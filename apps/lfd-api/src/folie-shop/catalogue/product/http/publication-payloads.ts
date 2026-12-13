import { z } from "zod";

import { localizedInputSchema } from "../../shared/http/reference-payloads.js";

/**
 * Forme des corps des gestes d'adresse d'un produit ; voir
 * `reference-payloads.ts` pour l'emplacement. Forme seulement : une adresse
 * mal formée, un titre trop long sont refusés par le domaine.
 */

export const changeProductSlugSchema = z.strictObject({ slug: z.string() });
export type ChangeProductSlugBody = z.infer<typeof changeProductSlugSchema>;

/** `null` : la boutique prend le nom, ou n'affiche pas de description. */
export const setProductSeoSchema = z.strictObject({
  title: localizedInputSchema.nullable(),
  description: localizedInputSchema.nullable(),
});
export type SetProductSeoBody = z.infer<typeof setProductSeoSchema>;
