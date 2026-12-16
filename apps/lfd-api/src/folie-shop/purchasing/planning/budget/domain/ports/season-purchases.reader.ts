/** Un article d'une commande passée de la saison, et ce qu'on en attend encore. */
export interface SeasonPurchase {
  readonly orderItemId: string;
  readonly sku: string;
  readonly currencyCode: string;
  /** Par pièce, en unité mineure de la devise. */
  readonly unitPriceMinor: number;
  /**
   * Le reste à mettre en conteneur d'une commande passée, plus ce qui voyage :
   * la même règle que l'à venir (§ 5.5). Ce qui est reçu n'y est plus.
   */
  readonly awaitedPieces: number;
}

/**
 * **Ce que les commandes d'une saison engagent encore** (`plan-stock.md`,
 * § 10.3 bis) : les passées et les soldées ; ni brouillon, ni annulée.
 */
export abstract class SeasonPurchasesReader {
  /** @param exceptOrderId une commande à laisser de côté, pour la comparer au reste ; `null` : aucune. */
  abstract of(seasonId: string, exceptOrderId: string | null): Promise<readonly SeasonPurchase[]>;
}
