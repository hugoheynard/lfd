import type { PurchaseState } from "../purchase.js";

/** Pourquoi une commande est à rembourser. */
export type RefundDueReason = "unfulfilled" | "tickets_cancelled";

/** Une commande dont l'argent est à rendre, telle que l'équipe la lit. */
export interface RefundDue {
  readonly purchaseId: string;
  readonly name: string;
  readonly email: string;
  readonly totalCents: number;
  readonly cardAccount: string;
  readonly state: PurchaseState;
  readonly paidAt: Date;
  readonly reason: RefundDueReason;
  /** Les billets payés de la commande déjà annulés, par l'équipe ou avec la soirée. */
  readonly cancelledTickets: number;
  readonly overbooked: boolean;
}

/**
 * **« À rembourser »** (`plan-e4.md`, § 13, point 5) : les commandes payées sans
 * place à donner, et celles dont un billet payé a été annulé. Le mur est dans
 * la requête : la société de l'événement.
 */
export abstract class RefundsDueReader {
  /** Les plus anciennes d'abord. */
  abstract ofEvent(eventId: string, legalEntityId: string): Promise<readonly RefundDue[]>;

  /** Les billets de cette commande déjà annulés. */
  abstract cancelledTicketsOf(purchaseId: string, legalEntityId: string): Promise<number>;
}
