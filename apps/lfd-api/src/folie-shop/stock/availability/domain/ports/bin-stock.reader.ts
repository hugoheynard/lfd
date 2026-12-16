/** Des pièces d'un SKU posées à une adresse, pour un emplacement. */
export interface BinStock {
  readonly sku: string;
  /** À qui sont les pièces : l'en-ligne partage les adresses de son entrepôt. */
  readonly locationId: string;
  readonly binId: string;
  readonly binCode: string;
  readonly quantity: number;
}

/** Ce qu'on cherche ; un critère absent ne filtre pas. */
export interface BinStockFilter {
  readonly locationIds?: readonly string[];
  readonly skus?: readonly string[];
}

/**
 * **Où sont les pièces** (`plan-stock.md`, § 5.3) : le physique, adresse par
 * adresse, en une requête. Aucun réservé : une réservation se tient à
 * l'emplacement, jamais à une étagère.
 */
export abstract class BinStockReader {
  /** Par adresse puis par SKU ; une adresse vide n'a pas d'entrée. */
  abstract placed(filter: BinStockFilter): Promise<readonly BinStock[]>;
}
