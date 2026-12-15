/** Ce qu'est l'emplacement qui tient les pièces. */
export type StockHolderKind = "warehouse" | "shop" | "online" | "quarantine" | "transit";

/** Le stock d'un SKU à un emplacement, tous lots et toutes adresses confondus. */
export interface StockOnHand {
  readonly sku: string;
  readonly locationId: string;
  readonly locationName: string;
  readonly locationKind: StockHolderKind;
  /** Les pièces présentes. */
  readonly onHand: number;
  /** Les pièces promises par une réservation vivante et non échue. */
  readonly reserved: number;
  /** `onHand − reserved`. */
  readonly available: number;
}

/**
 * **Ce qu'on a, par lot de SKU** (`plan-stock.md`, § 5.3, § 5.4, § 11) :
 * physique, réservé et disponible, par emplacement, transit et quarantaine
 * compris. Une réservation échue ne compte déjà plus, même si le balayage ne
 * l'a pas encore relâchée : l'écriture la relâche avant de refuser. Une
 * requête, quel que soit le lot ; aucune valeur.
 */
export abstract class StockOnHandReader {
  /** Un SKU sans pièce n'a pas d'entrée ; les emplacements par nom. */
  abstract onHandOf(skus: readonly string[]): Promise<ReadonlyMap<string, readonly StockOnHand[]>>;
}
