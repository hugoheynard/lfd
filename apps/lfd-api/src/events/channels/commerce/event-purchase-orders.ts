/** Le bon de l'atelier d'où part une commande, et le jour où elle se remet. */
export interface EventSupplyRequest {
  readonly eventId: string;
  readonly purchaseOrderId: string;
  /** `AAAA-MM-JJ`. */
  readonly day: string;
}

/** La commande écrite, à rattacher à son bon. */
export interface EventSupplyPlacement extends EventSupplyRequest {
  readonly orderId: string;
  readonly staffUserId: string;
}

/**
 * **Commander à l'atelier depuis un bon** — déclaré ET implémenté par les
 * événements ; la passation du commerce l'appelle. Les deux gestes appliquent la
 * même règle et lèvent les mêmes refus, qui sont ceux des événements.
 */
export abstract class EventPurchaseOrders {
  /** Le bon se commande-t-il pour ce jour ? N'écrit rien ; rejugé par {@link attach}. */
  abstract judge(request: EventSupplyRequest): Promise<void>;

  /**
   * Rattache la commande au bon, DANS la transaction qui l'écrit : un refus annule la
   * commande. Le lien d'une commande annulée se referme, le neuf prend sa place.
   */
  abstract attach(placement: EventSupplyPlacement): Promise<void>;
}
