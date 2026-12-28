import type { PurchaseTicketTally } from "../purchase.js";
import type { PurchaseState } from "../purchase.js";

/** Pourquoi une commande est à rembourser. */
export type RefundDueReason = "unfulfilled" | "tickets_cancelled" | "resold";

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
  /** Les billets payés de la commande annulés, par l'équipe ou avec la soirée, que rien n'a encore rendus. */
  readonly cancelledTickets: number;
  /** Ce qui reste à rendre, en centimes. */
  readonly dueCents: number;
  readonly overbooked: boolean;
  /** L'annonce vendue dont le vendeur n'est pas encore remboursé : elle se relance. `null` hors revente. */
  readonly resaleListingId: string | null;
}

/**
 * **« À rembourser »** (`plan-e4.md`, § 13, point 5) : les commandes payées sans
 * place à donner, celles dont un billet payé a été annulé, et le vendeur de chaque
 * billet revendu (`plan-e6.md`, § 6.5), une ligne par billet — tant qu'aucune
 * décision de remboursement ne les a rendus (`plan-e5.md`, § 6.2). Le mur est dans
 * la requête : la société de l'événement.
 */
export abstract class RefundsDueReader {
  /** Les plus anciennes d'abord. */
  abstract ofEvent(eventId: string, legalEntityId: string): Promise<readonly RefundDue[]>;

  /** Les billets d'une commande : annulés l'argent gardé, et encore valides. */
  abstract ticketsOf(purchaseId: string, legalEntityId: string): Promise<PurchaseTicketTally>;
}
