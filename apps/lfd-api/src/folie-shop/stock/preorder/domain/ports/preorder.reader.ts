/** Ce qu'un contingent laisse encore vendre. */
export interface PreorderPlacesLeft {
  readonly locationId: string;
  readonly sku: string;
  readonly left: number;
}

/** Une ligne de commande qui attend des pièces. */
export interface WaitingOrderLine {
  readonly orderLineRef: string;
  readonly pieces: number;
}

/** Un contingent ouvert, et ceux qui comptent dessus. */
export interface OpenPreorderQuota {
  readonly locationId: string;
  readonly locationName: string;
  readonly warehouseId: string;
  readonly warehouseName: string;
  readonly sku: string;
  readonly cap: number;
  /** Par ordre d'arrivée ; une précommande échue n'y est plus. */
  readonly waiting: readonly WaitingOrderLine[];
}

/**
 * Le port de lecture de la précommande. Une précommande échue ne compte déjà
 * plus, même si le balayage ne l'a pas passée : la pose la rend avant de refuser.
 */
export abstract class PreorderReader {
  /** Les contingents ouverts de ces SKU ; un SKU sans contingent n'a pas d'entrée. */
  abstract placesLeft(skus: readonly string[]): Promise<readonly PreorderPlacesLeft[]>;

  /** Les contingents ouverts, par SKU ; `skus` absent : tous. */
  abstract open(skus?: readonly string[]): Promise<readonly OpenPreorderQuota[]>;

  /** Les contingents où des précommandes sont échues : où le balayage doit passer. */
  abstract due(
    now: Date,
    limit: number,
  ): Promise<readonly { readonly locationId: string; readonly sku: string }[]>;
}
