/** Un produit du catalogue qu'une ligne d'événement peut nommer. */
export interface EventArticle {
  readonly sku: string;
  readonly name: string;
  /** Au poids, la quantité d'une ligne compte des grammes. */
  readonly saleUnit: "piece" | "weight";
}

/**
 * **Les produits que l'équipe peut commander à l'atelier** — déclaré ici,
 * implémenté par le catalogue du commerce : le rayon public, celui que vend la commande
 * de particulier qui part du bon. Sans prix : une ligne d'événement n'en porte pas.
 */
export abstract class EventArticles {
  /** Tous, dans l'ordre du catalogue. */
  abstract list(): Promise<readonly EventArticle[]>;

  /** Ceux de ces SKU, en UNE lecture ; un SKU inconnu ou retiré est absent. */
  abstract resolve(skus: readonly string[]): Promise<ReadonlyMap<string, EventArticle>>;
}
