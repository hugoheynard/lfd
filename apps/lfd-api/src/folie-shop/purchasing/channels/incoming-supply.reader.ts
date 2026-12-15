/** D'où viendra la marchandise : un conteneur, ou une commande pas encore expédiée. */
export interface IncomingSupplySource {
  readonly kind: "shipment" | "order";
  readonly id: string;
  readonly reference: string;
}

/** Des pièces d'un SKU attendues dans un entrepôt. */
export interface IncomingSupply {
  readonly sku: string;
  readonly warehouseId: string;
  readonly pieces: number;
  /**
   * Le jour de Paris attendu : l'arrivée du conteneur quand elle est connue,
   * sinon celle que la commande estime.
   */
  readonly expectedOn: string;
  readonly source: IncomingSupplySource;
}

/**
 * **L'à venir des achats, par lot de SKU** (`plan-stock.md`, § 5.5, § 11),
 * pour le stock : le reste à recevoir des conteneurs, plus le reste à mettre
 * en conteneur des commandes passées. Le stock y ajoutera ses transferts. Un
 * nombre de requêtes fixe, quel que soit le lot.
 */
export abstract class IncomingSupplyReader {
  /** Un SKU sans rien à venir n'a pas d'entrée ; l'arrivée la plus proche d'abord. */
  abstract incomingOf(
    skus: readonly string[],
  ): Promise<ReadonlyMap<string, readonly IncomingSupply[]>>;
}
