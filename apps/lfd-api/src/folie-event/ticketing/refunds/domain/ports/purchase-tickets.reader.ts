import type { Ticket } from "../../../tickets/domain/ticket.js";

/** Les billets d'une commande, et ceux qu'une décision a déjà rendus. */
export interface PurchaseTickets {
  readonly tickets: readonly Ticket[];
  readonly refunded: ReadonlySet<string>;
}

/**
 * **Les billets d'une commande, pour la rembourser** (`plan-e5.md`, § 6.2) —
 * lus dans la transaction du geste, la commande déjà verrouillée. Le mur est
 * dans la requête : la société de la commande.
 */
export abstract class PurchaseTicketsReader {
  abstract ofPurchase(purchaseId: string, legalEntityId: string): Promise<PurchaseTickets>;
}
