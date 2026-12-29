import type { OrderSaleUnit } from "@lfd/contracts";

import type { EventContactView } from "./admin-event-lines.js";
import type { EventFulfillmentView } from "./admin-events.js";

/**
 * **La commande passée à l'atelier depuis un bon** — ce qui la prépare, et ce que
 * l'événement en montre ensuite (`documentation/evenements/plan-bons-de-commande.md`,
 * § 5).
 */

/** `open` : elle est à faire ou à remettre. `done` : remise. `cancelled` : on peut commander de nouveau. */
export type EventSupplyOrderState = "open" | "done" | "cancelled";

/** La commande liée à une commande de l'événement, telle que le commerce la dit à cet instant. */
export interface EventSupplyOrderView {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly state: EventSupplyOrderState;
  /** `AAAA-MM-JJ` : peut différer du jour de l'événement, si elle a été modifiée. */
  readonly day: string;
  /** Le bon depuis lequel elle est partie, et sa version. */
  readonly purchaseOrderId: string;
  readonly purchaseOrderVersion: number;
}

/** Un article à mettre au panier. */
export interface EventSupplyLineView {
  readonly sku: string;
  readonly label: string;
  readonly saleUnit: OrderSaleUnit;
  /** En grammes pour un produit vendu au poids. */
  readonly quantity: number;
  readonly note: string | null;
}

/**
 * Une ligne du bon que la commande ne peut pas porter, à transmettre au fournil à la
 * main : `free`, un libellé libre ; `off_shelf`, un produit absent du rayon public.
 */
export interface EventSupplyLeftOutView {
  readonly label: string;
  /** Prête à lire : « 42 pièces ». */
  readonly quantity: string;
  readonly note: string | null;
  readonly reason: "free" | "off_shelf";
}

/**
 * **Ce qui préremplit la saisie d'une commande particulier**, lu sur le bon figé.
 * L'équipe choisit la personne, le créneau et valide ; rien n'est encore passé.
 */
export interface EventSupplyDraftView {
  readonly eventId: string;
  readonly eventName: string;
  readonly purchaseOrderId: string;
  /** `BC-2026-0001`. */
  readonly number: string;
  readonly version: number;
  readonly organizerName: string | null;
  /** `AAAA-MM-JJ`. */
  readonly day: string;
  /** `HH:MM`, l'heure de remise : elle aide à choisir le créneau, elle ne le choisit pas. */
  readonly time: string;
  readonly fulfillment: EventFulfillmentView;
  /** Le client de l'événement, pour chercher ou créer sa fiche ; `null` une fois effacé. */
  readonly contact: EventContactView | null;
  /** « Réveillon — commandé par CRAZEATIVITY » : la note proposée, que l'équipe complète. */
  readonly orderNote: string;
  readonly lines: readonly EventSupplyLineView[];
  readonly leftOut: readonly EventSupplyLeftOutView[];
  /** Pourquoi ce bon ne se commande pas, avec le geste de sortie ; `null` : il se commande. */
  readonly blocked: string | null;
}

/** L'événement d'où vient une commande, pour sa fiche. */
export interface OrderEventOriginView {
  readonly eventId: string;
  readonly eventName: string;
  readonly organizerName: string | null;
  readonly purchaseOrderNumber: string;
}
