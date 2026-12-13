import { z } from "zod";

/**
 * La **forme** des textes et des filtres communs aux écrans du référentiel.
 *
 * Gardée ici plutôt que dans `@lfd/backoffice-contracts` : aucun écran ne la
 * lit encore (les écrans viennent au lot C9, avec leur paquet de contrats,
 * `plan-catalogue.md` § 8.2). Elle y montera avec le premier lecteur.
 *
 * Forme seulement : un français vide passe ici et se fait refuser par le
 * domaine, qui le dit dans ses mots.
 */
export const localizedInputSchema = z.strictObject({
  fr: z.string(),
  en: z.string().optional(),
  it: z.string().optional(),
});

/** L'onglet de la liste : en service, ou archivées. Les supprimées ne se listent pas. */
export const listedStatusQuerySchema = z.object({
  status: z.enum(["active", "archived"]).default("active"),
});
export type ListedStatusQuery = z.infer<typeof listedStatusQuerySchema>;
