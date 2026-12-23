import type { TicketCancellationReason } from "../../tickets/domain/ticket.js";
import { UnknownFiscalValueError } from "./fiscal-export-errors.js";

/** Les mots du fichier : il est lu par le cabinet, pas par le code. */
const MENTIONS: Readonly<Record<string, string>> = {
  paid: "Payant",
  invitation: "Offert",
  free: "Gratuit",
};

const TICKET_STATES: Readonly<Record<string, string>> = {
  valid: "Valide",
  used: "Entré",
};

/**
 * Le dernier billet d'une chaîne n'est jamais `rescheduled` ni `transferred` : son
 * réémis le suit. Tout autre motif a son mot, tenu par le type : un motif oublié
 * refuserait le fichier entier de la société.
 */
const CANCELLATIONS: Readonly<
  Record<Exclude<TicketCancellationReason, "rescheduled" | "transferred">, string>
> = {
  returned_by_holder: "Annulé par son détenteur",
  cancelled_by_team: "Annulé par l'équipe",
  event_cancelled: "Annulé avec la soirée",
  refunded: "Remboursé",
  resold: "Revendu à un autre client",
};

const PURCHASE_STATES: Readonly<Record<string, string>> = {
  open: "Ouverte",
  paid: "Payée",
  paid_unfulfilled: "Payée sans billet",
  refunded_by_hand: "Remboursée à la main",
  refunded: "Remboursée",
};

/** @throws {UnknownFiscalValueError} une mention que l'export ne connaît pas. */
export function mentionLabel(mention: string, ticketCode: string): string {
  return labelOf(MENTIONS, mention, "mention", ticketCode);
}

/** @throws {UnknownFiscalValueError} un état ou un motif d'annulation inconnu. */
export function ticketStateLabel(
  state: string,
  cancellationReason: string | null,
  ticketCode: string,
): string {
  if (state !== "cancelled") {
    return labelOf(TICKET_STATES, state, "état", ticketCode);
  }
  return labelOf(CANCELLATIONS, cancellationReason ?? "", "motif d'annulation", ticketCode);
}

/** @throws {UnknownFiscalValueError} un état de commande inconnu. */
export function purchaseStateLabel(state: string | null, ticketCode: string): string {
  return state === null ? "" : labelOf(PURCHASE_STATES, state, "état de commande", ticketCode);
}

function labelOf(
  labels: Readonly<Record<string, string>>,
  value: string,
  field: string,
  ticketCode: string,
): string {
  const label = labels[value];
  if (label === undefined) {
    throw new UnknownFiscalValueError(field, value, ticketCode);
  }
  return label;
}
