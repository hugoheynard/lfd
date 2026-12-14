import type { FolieShopLocalizedInput } from "./catalogue-text.js";

/**
 * Les corps des gestes de présentation d'un produit de la Folie Shop — fiche
 * textile, coupe, galeries, textes pour les moteurs de recherche
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.5, § 5.8, § 5.9). Des
 * codes des listes fermées que `GET /folie-shop/admin/vocabularies` nomme ;
 * le domaine refuse, dans ses mots, une fibre inconnue, une somme qui ne fait
 * pas 100, un pays inconnu ou une image en double.
 */

/** Une fibre de la composition et sa part, en pourcentage entier. */
export interface FolieShopCompositionPart {
  readonly fibre: string;
  readonly percent: number;
}

/** Les pays ISO 3166-1 alpha-2 et la part recyclée ; `null` : pas dit. */
export interface FolieShopTraceabilityInput {
  readonly weavingCountry: string | null;
  readonly dyeingCountry: string | null;
  readonly makingCountry: string | null;
  readonly recycledPercent: number | null;
}

/** `PATCH …/:id/garment` : la fiche textile entière. `null` : pas encore dite. */
export interface SetFolieShopGarmentPayload {
  readonly composition: readonly FolieShopCompositionPart[] | null;
  readonly careInstructions: readonly string[];
  readonly traceability: FolieShopTraceabilityInput | null;
}

/** `PATCH …/:id/fit` : la coupe et la taille que porte le mannequin ; `null` efface. */
export interface SetFolieShopFitPayload {
  readonly fit: string | null;
  readonly model: { readonly sizeId: string; readonly heightCm: number } | null;
}

/**
 * `PATCH …/:id/gallery` et `PATCH …/:id/colours/:colourId/media` : les URL de
 * la médiathèque, dans l'ordre ; vide : plus de galerie.
 */
export interface SetFolieShopImagesPayload {
  readonly images: readonly string[];
}

/** `PATCH …/:id/seo` : `null` — la boutique prend le nom, ou le début de la description. */
export interface SetFolieShopProductSeoPayload {
  readonly title: FolieShopLocalizedInput | null;
  readonly description: FolieShopLocalizedInput | null;
}
