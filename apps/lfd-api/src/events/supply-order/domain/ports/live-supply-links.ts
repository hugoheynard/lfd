/** Un lien en vigueur : la commande de l'événement, et celle du commerce. */
export interface LiveSupplyLink {
  readonly eventOrderId: string;
  readonly orderId: string;
}

/** Les liens en vigueur d'un événement : ce qui peut empêcher de le déplacer. */
export abstract class LiveSupplyLinks {
  abstract ofEvent(eventId: string): Promise<readonly LiveSupplyLink[]>;
}
