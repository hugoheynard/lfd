/**
 * Les textes et le statut communs aux écrans du catalogue de la **Folie Shop**
 * (`documentation/folie-shop/plan-catalogue.md`, § 8.0).
 *
 * Une langue à elle, et non celle du référentiel du café : le bloc
 * `folie-shop` ne partage rien avec `pim` (§ 1). Le français fait foi ;
 * l'anglais et l'italien sont facultatifs.
 */

/** Un texte traduisible tel que l'API le rend : `fr` toujours présent. */
export interface FolieShopLocalizedText {
  readonly fr: string;
  readonly en?: string;
  readonly it?: string;
}

/**
 * Un texte tel que l'écran le propose : n'importe quelle langue peut manquer.
 * Un français vide est refusé par le domaine, dans ses mots.
 */
export interface FolieShopLocalizedInput {
  readonly fr: string;
  readonly en?: string;
  readonly it?: string;
}

/**
 * L'onglet d'une liste du référentiel : en service, ou archivé. Les éléments
 * supprimés ne se listent pas et ne se lisent plus (404).
 */
export type FolieShopListedStatus = "active" | "archived";
