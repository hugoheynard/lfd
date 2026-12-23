import type { TicketCancellationReason } from "../../tickets/domain/ticket.js";
import type { PurchasedTicket } from "./refund-decision.js";

/**
 * Pourquoi un billet ne se rend pas : entré, déjà rendu, ou reporté — son
 * argent a suivi le billet réémis, c'est lui qui se rend —, ou donné, de même :
 * le billet du nouveau porteur, de la même commande. `null` : il se rend.
 */
export type RefundBlock = "used" | "refunded" | "rescheduled" | "transferred" | null;

/** Un billet annulé qui laisse son argent encaissé : il se rend sans être touché. */
export const MONEY_KEPT: readonly TicketCancellationReason[] = [
  "cancelled_by_team",
  "event_cancelled",
];

/**
 * Ce qui empêche de rendre ce billet, le même jugement pour l'aperçu et pour
 * la décision : entré, ou déjà rendu (une décision, ou annulé sans argent gardé).
 */
export function refundBlockOf(ticket: PurchasedTicket): RefundBlock {
  if (ticket.refunded) {
    return "refunded";
  }
  if (ticket.state === "used") {
    return "used";
  }
  const reason = ticket.cancellationReason;
  if (ticket.state === "cancelled" && (reason === "rescheduled" || reason === "transferred")) {
    return reason;
  }
  if (ticket.state === "cancelled" && (reason === null || !MONEY_KEPT.includes(reason))) {
    return "refunded";
  }
  return null;
}

/**
 * Les billets que la commande tient encore : un billet reporté ou donné est
 * remplacé par son réémis, de la même commande — la commande entière se rend sans lui.
 */
export function standingTicketsOf(tickets: readonly PurchasedTicket[]): readonly PurchasedTicket[] {
  return tickets.filter((ticket) => {
    const block = refundBlockOf(ticket);
    return block !== "rescheduled" && block !== "transferred";
  });
}
