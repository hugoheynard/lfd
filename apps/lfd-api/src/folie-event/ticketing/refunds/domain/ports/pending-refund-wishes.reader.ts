import type { WishedTicket } from "../refund-wish.js";

/** Une demande en attente, telle que l'équipe la lit avant de valider. */
export interface PendingRefundWish {
  readonly id: string;
  readonly purchaseId: string;
  /** Le nom donné à la commande. */
  readonly buyerName: string;
  readonly requestedAt: Date;
  readonly ticketCode: string;
  /** Le tarif imprimé sur le billet, en français. */
  readonly ticketTypeName: string;
  /** Le début de la séance imprimé sur le billet. */
  readonly startsAt: Date;
  /** Le prix payé, imprimé sur le billet. */
  readonly priceCents: number;
  readonly ticket: WishedTicket;
}

/**
 * **Les demandes de remboursement en attente d'un événement** (`plan-e5.md`,
 * § 12.5) — une requête, le mur dans le `where`, dans l'ordre où elles sont
 * arrivées.
 */
export abstract class PendingRefundWishesReader {
  abstract ofEvent(eventId: string, legalEntityId: string): Promise<readonly PendingRefundWish[]>;
}
