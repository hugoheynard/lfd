/**
 * **Ce que le produit a besoin de savoir de la médiathèque** : ces images y
 * sont-elles déposées ? Un produit ne porte qu'une image déposée — la règle
 * du référentiel du café (décidée par Hugo le 2026-09-23), reprise ici : une
 * URL inventée ou mal recopiée serait une galerie qui n'affiche rien.
 *
 * Déclaré par le catalogue, qui en a besoin, et implémenté par la racine de
 * composition sur la médiathèque (`appBootstrap/wiring/folie-shop/folie-shop-image-library.module.ts`) :
 * la médiathèque ne publie aucune lecture de ce genre dans ses canaux, et
 * `media → folie-shop` est interdit. Publié par `catalogue/channels/media/`.
 */
export abstract class ProductImageLibrary {
  /** Celles de ces URL que la médiathèque connaît ; une inconnue est absente du résultat. */
  abstract known(urls: readonly string[]): Promise<ReadonlySet<string>>;
}
