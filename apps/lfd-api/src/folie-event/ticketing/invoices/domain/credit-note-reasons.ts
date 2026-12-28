import type { RefundReason } from "../../refunds/domain/refund-decision.js";

const REASONS: Readonly<Record<RefundReason, string>> = {
  team_gesture: "Billets remboursés par l'organisateur",
  event_cancelled: "Soirée annulée : billets remboursés",
  rescheduled_refund: "Séance reportée : billets remboursés à la demande de l'acheteur",
  paid_unfulfilled: "Paiement sans place : commande remboursée",
  buyer_request: "Billets remboursés à la demande de l'acheteur",
  resold: "Billet revendu à un autre client : vendeur remboursé",
};

/** Le motif imprimé sur l'avoir (BG-1), d'après celui de la décision. */
export function creditNoteReasonOf(reason: RefundReason): string {
  return REASONS[reason];
}

/** Un motif de décision relu en base, tel que l'avoir le connaît ; inconnu : `null`. */
export function refundReasonOf(value: string): RefundReason | null {
  return KNOWN.find((reason) => reason === value) ?? null;
}

const KNOWN: readonly RefundReason[] = [
  "team_gesture",
  "event_cancelled",
  "rescheduled_refund",
  "paid_unfulfilled",
  "buyer_request",
  "resold",
];
