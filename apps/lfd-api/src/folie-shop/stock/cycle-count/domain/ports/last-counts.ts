/** Un article qu'un inventaire validé a cherché partout dans un emplacement. */
export interface LastCount {
  readonly sku: string;
  readonly countedAt: Date;
}

/**
 * Le dernier comptage de chaque article, par emplacement (`plan-stock.md`,
 * § 10.4). Il s'écrit à la validation : plus tard, plus rien ne dirait quelles
 * étagères portaient l'article ce jour-là.
 */
export abstract class LastCounts {
  abstract at(locationId: string): Promise<readonly LastCount[]>;

  /** Un comptage plus ancien que celui déjà écrit ne le remplace pas. */
  abstract record(locationId: string, countId: string, counts: readonly LastCount[]): Promise<void>;
}
