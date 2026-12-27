import type { EventOrderRequest } from "./event-order-request.js";

/** **Modifier une commande** d'un événement : l'ensemble remplace le précédent. */
export class ReviseEventOrderCommand {
  constructor(
    readonly eventId: string,
    readonly orderId: string,
    readonly order: EventOrderRequest,
    readonly staffUserId: string,
  ) {}
}
