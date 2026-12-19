import type { CardCollection } from "../../../../payment/channels/requests/index.js";

/**
 * Ce que l'acheteur reçoit en payant (`plan-e4.md`, § 9) : la commande, son
 * montant et l'instruction de collecte du prestataire. La clé publique du
 * compte se relit ensuite sur la commande (`…/purchases/:id/card-key`).
 */
export interface FolieEventPaymentStartView {
  readonly purchaseId: string;
  readonly amountCents: number;
  readonly collection: CardCollection;
}

/** Une commande à rembourser, telle que l'équipe la lit (`plan-e4.md`, § 13, point 5). */
export interface FolieEventRefundDueView {
  readonly purchaseId: string;
  readonly name: string;
  readonly email: string;
  readonly totalCents: number;
  readonly cardAccount: string;
  readonly state: "paid" | "paid_unfulfilled";
  readonly paidAt: string;
  /** `unfulfilled` : payée sans place ; `tickets_cancelled` : un billet payé annulé. */
  readonly reason: "unfulfilled" | "tickets_cancelled";
  readonly cancelledTickets: number;
  readonly overbooked: boolean;
}
