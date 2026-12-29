import type { EventSupplyOrderState } from "@lfd/backoffice-contracts";

/** Une commande passée depuis un bon, telle que le commerce la dit à cet instant. */
export interface EventLinkedOrder {
  readonly orderId: string;
  readonly orderNumber: string;
  /** `AAAA-MM-JJ`, le jour où elle se remet. */
  readonly day: string;
  readonly state: EventSupplyOrderState;
}

/**
 * **Où en sont les commandes que l'atelier prépare pour un événement** — déclaré
 * ici, implémenté par les commandes du commerce. Rien ne prévient l'événement
 * qu'une commande change : il la relit.
 */
export abstract class EventLinkedOrders {
  /** En UNE lecture, dans la transaction de l'appelant ; une commande inconnue est absente. */
  abstract find(orderIds: readonly string[]): Promise<readonly EventLinkedOrder[]>;
}
