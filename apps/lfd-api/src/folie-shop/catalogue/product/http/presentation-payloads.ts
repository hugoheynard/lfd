import { z } from "zod";

/**
 * Forme des corps de la fiche textile, de la coupe et des galeries ; voir
 * `reference-payloads.ts` pour l'emplacement. Forme seulement : une fibre
 * inconnue, une somme qui ne fait pas 100, un pays inconnu, une taille hors
 * de la grille ou une image en double sont refusés par le domaine, dans ses
 * mots.
 */

export const setProductGarmentSchema = z.strictObject({
  /** `null` : pas encore dite. */
  composition: z.array(z.strictObject({ fibre: z.string(), percent: z.number() })).nullable(),
  careInstructions: z.array(z.string()),
  /** `null`, ou chaque champ `null` : rien de dit. */
  traceability: z
    .strictObject({
      weavingCountry: z.string().nullable(),
      dyeingCountry: z.string().nullable(),
      makingCountry: z.string().nullable(),
      recycledPercent: z.number().nullable(),
    })
    .nullable(),
});
export type SetProductGarmentBody = z.infer<typeof setProductGarmentSchema>;

export const setProductFitSchema = z.strictObject({
  fit: z.string().nullable(),
  model: z.strictObject({ sizeId: z.string().min(1), heightCm: z.number() }).nullable(),
});
export type SetProductFitBody = z.infer<typeof setProductFitSchema>;

/** Les URL de la médiathèque, dans l'ordre ; vide : plus de galerie. */
export const setProductImagesSchema = z.strictObject({ images: z.array(z.string()) });
export type SetProductImagesBody = z.infer<typeof setProductImagesSchema>;
