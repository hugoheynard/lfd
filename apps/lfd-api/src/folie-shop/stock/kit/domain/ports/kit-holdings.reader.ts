/** Ce qu'un article a au stock, et qui l'empêche de devenir un kit virtuel. */
export interface KitHoldings {
  /** Le physique, par emplacement, transit et quarantaine compris. */
  readonly pieces: readonly {
    readonly locationName: string;
    readonly onHand: number;
    readonly reserved: number;
  }[];
  /** Les points de vente où il a un seuil de réassort. */
  readonly replenishedAt: readonly string[];
  /** Les boutiques où un écart de vente attend un inventaire. */
  readonly discrepanciesAt: readonly string[];
  /** Les en-lignes où il est ouvert en précommande ; absent : aucun. */
  readonly preorderedAt?: readonly string[];
}

/** Le port de lecture de ce qui retient un article au stock (`plan-stock.md`, § 7.5). */
export abstract class KitHoldingsReader {
  abstract of(sku: string): Promise<KitHoldings>;
}
