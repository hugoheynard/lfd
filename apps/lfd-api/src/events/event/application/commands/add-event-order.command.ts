import type { EventOrderRequest } from "./event-order-request.js";

/** **Ajouter une commande** à un événement. */
export class AddEventOrderCommand {
  constructor(
    readonly eventId: string,
    readonly order: EventOrderRequest,
    readonly staffUserId: string,
    /** La clé que l'écran a fabriquée pour CET ajout : un envoi rejoué n'en crée qu'une. */
    readonly intentKey: string,
  ) {}
}
