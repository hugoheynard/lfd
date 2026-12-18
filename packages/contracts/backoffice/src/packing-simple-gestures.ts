import { z } from "zod";

/**
 * **Les corps des gestes du colisage simple** (plan
 * `documentation/colisage/plan-niveaux-de-suivi-colisage.md`) — la forme
 * seulement : l'agrégat du colisage refuse ce que la règle refuse.
 */

/**
 * Combien des pièces MANQUANTES portent chaque option (« 1 × tranché ») ;
 * `[]` = aucune. Absent : on n'en dit rien, le serveur retire le « sans »
 * d'abord.
 */
const missingOptionsSchema = z.array(
  z.object({
    groupName: z.string().min(1),
    choiceLabel: z.string().min(1),
    quantity: z.number().int().min(1),
  }),
);

/**
 * « Il manque » : les options des pièces manquantes, par SKU qui en parle.
 * Un corps absent vaut un corps vide : le geste se signale aussi sans rien dire.
 */
export const packingShortfallBodySchema = z
  .object({
    missingOptions: z
      .array(z.object({ sku: z.string().min(1), options: missingOptionsSchema }))
      .optional(),
  })
  .default({});
export type PackingShortfallBody = z.infer<typeof packingShortfallBodySchema>;

/** « Problème » : ce qui est vraiment là, par SKU. */
export const packingProblemBodySchema = z.object({
  lines: z.array(
    z.object({
      sku: z.string().min(1),
      present: z.number().int().min(0),
      missingOptions: missingOptionsSchema.optional(),
    }),
  ),
});
export type PackingProblemBody = z.infer<typeof packingProblemBodySchema>;

/** « Pièces retrouvées » : par SKU, combien — une ligne au moins. */
export const packingFoundBodySchema = z.object({
  lines: z.array(z.object({ sku: z.string().min(1), quantity: z.number().int().min(1) })).min(1),
});
export type PackingFoundBody = z.infer<typeof packingFoundBodySchema>;

/** « Tout est prêt » : rien à dire, le serveur relit la fiche et la réserve. */
export const packingAllReadyBodySchema = z.object({});
export type PackingAllReadyBody = z.infer<typeof packingAllReadyBodySchema>;
