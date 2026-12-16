/** Un seuil en vigueur. */
export interface ReplenishmentRuleView {
  readonly locationId: string;
  readonly sku: string;
  readonly minimum: number;
  readonly target: number;
}

/** Le port de **lecture** des seuils, distinct du dépôt (ISP). */
export abstract class ReplenishmentRuleReader {
  /** Ceux d'un point de vente, en vigueur, par SKU. */
  abstract at(locationId: string): Promise<readonly ReplenishmentRuleView[]>;
}
