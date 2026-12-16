/** D'où viennent les pièces : un conteneur, une commande pas encore expédiée, un transfert en route. */
export interface IncomingStockSource {
  readonly kind: "shipment" | "order" | "transfer";
  readonly id: string;
  readonly reference: string;
}

/** Des pièces d'un SKU attendues à un emplacement. */
export interface IncomingStock {
  readonly sku: string;
  readonly locationId: string;
  readonly pieces: number;
  /** Le jour de Paris attendu ; passé, l'arrivée est en retard. */
  readonly expectedOn: string;
  readonly source: IncomingStockSource;
}

/**
 * **L'à venir, par lot de SKU** (`plan-stock.md`, § 5.5, § 11) : ce que les
 * achats attendent aux entrepôts, et ce qui est en transit vers chaque
 * emplacement. Un nombre de requêtes fixe, quel que soit le lot.
 */
export abstract class IncomingStockReader {
  /** Un SKU sans rien à venir n'a pas d'entrée ; l'arrivée la plus proche d'abord. */
  abstract incomingOf(
    skus: readonly string[],
  ): Promise<ReadonlyMap<string, readonly IncomingStock[]>>;
}
