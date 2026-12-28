import type { EventLineItem } from "../../../event/domain/entities/event-line.js";

/** Une ligne du bon. `lineId` rapproche deux versions quand le libellé a changé. */
export interface PurchaseOrderLine {
  readonly lineId: string;
  readonly section: string | null;
  readonly label: string;
  readonly item: EventLineItem;
  /** En grammes pour un produit vendu au poids. */
  readonly quantity: number;
  readonly note: string | null;
}

/** Une livraison ne dit pas où : l'adresse est une donnée personnelle, gardée à part. */
export type PurchaseOrderHandover =
  { readonly method: "pickup"; readonly pickupName: string } | { readonly method: "delivery" };

/**
 * **Ce qu'un bon fige** à l'émission. Il ne bouge plus et ne s'efface pas :
 * aucune personne ni aucune adresse n'y entre, elles sont au
 * {@link PurchaseOrderRecipient}.
 */
export interface PurchaseOrderContent {
  readonly eventName: string;
  /** Qui commande ; `null` sur un bon figé sans organisateur. */
  readonly organizerName: string | null;
  readonly orderName: string;
  /** `AAAA-MM-JJ`. */
  readonly day: string;
  /** `HH:MM`, l'heure de Paris. */
  readonly time: string;
  readonly handover: PurchaseOrderHandover;
  readonly supplierName: string;
  /** Dans l'ordre de la commande. */
  readonly lines: readonly PurchaseOrderLine[];
}
