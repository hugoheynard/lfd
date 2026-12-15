import type { OrderItemReference } from "./order-item-reference.js";

/** Un conteneur à recevoir, dans la liste. */
export interface AwaitedShipment {
  readonly id: string;
  readonly reference: string;
  readonly warehouseId: string;
  /** Le jour de Paris de son arrivée au dépôt. */
  readonly arrivedOn: string;
  readonly pieces: number;
}

/** Ce qu'un conteneur annonce, recopié à l'ouverture de sa réception. */
export interface AnnouncedShipment {
  readonly id: string;
  readonly reference: string;
  readonly warehouseId: string;
  /** Arrivé au dépôt, et pas encore reçu : sa réception peut s'ouvrir. */
  readonly awaitsReceipt: boolean;
  /** Son état, en mots, pour un refus. */
  readonly stateLabel: string;
  /** Dans l'ordre de passage des commandes : c'est l'ordre d'imputation du compté. */
  readonly lines: readonly (OrderItemReference & { readonly pieces: number })[];
}

/**
 * **Les conteneurs arrivés** (`plan-stock.md`, § 5.6), que le stock déclare et
 * que les achats implémentent. Une fois arrivé, un conteneur garde son
 * contenu et sa destination : l'attendu recopié reste vrai.
 */
export abstract class ArrivedShipmentsReader {
  /** Les conteneurs arrivés et pas encore reçus, le plus ancien d'abord. */
  abstract awaiting(): Promise<readonly AwaitedShipment[]>;

  /** Le conteneur, quel que soit son état ; `null` s'il n'existe pas. */
  abstract announced(shipmentId: string): Promise<AnnouncedShipment | null>;
}
