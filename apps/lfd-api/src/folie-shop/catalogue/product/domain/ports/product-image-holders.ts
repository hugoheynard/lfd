/** Un produit qui affiche une image, nommé pour l'écran de la médiathèque. */
export interface ProductImageHolder {
  readonly productId: string;
  /** Le nom français du produit ; jamais vide. */
  readonly label: string;
}

/**
 * Le port de **lecture** des produits qui portent une image, au service de la
 * médiathèque (`media/channels/carriers/`). Un produit compte une fois, quelle
 * que soit la galerie, et une galerie de couleur retirée de l'axe compte
 * aussi : elle reste rattachée (`plan-catalogue.md`, § 5.8). Un produit
 * supprimé ne compte plus : il ne revient sur aucun écran.
 */
export abstract class ProductImageHolders {
  /** Combien de produits portent chacune de ces URL ; une URL que personne ne porte est absente. */
  abstract usesOf(urls: readonly string[]): Promise<ReadonlyMap<string, number>>;

  /** Les produits qui portent cette URL, par nom. */
  abstract holdersOf(url: string): Promise<readonly ProductImageHolder[]>;
}
