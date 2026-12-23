import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import type { TicketHolder } from "../../keys/domain/access-tokens.js";
import type { TicketSnapshot, TicketText } from "./ticket-snapshot.js";

/**
 * Le détenteur d'un billet : l'inscription, la commande ou l'offre qui l'a
 * émis — une seule des trois (`ticket_issued_by`, en SQL). Un billet réémis
 * au report garde le détenteur de celui qu'il remplace : le réémis d'une offre
 * est tenu par son offre racine. Un billet donné est à qui l'a accepté, et à
 * personne d'autre : la commande garde l'argent, pas le billet.
 */
export function holderOfTicket(ticket: TicketSnapshot): TicketHolder {
  if (ticket.transferId !== null) {
    return { kind: "transfer", id: ticket.transferId };
  }
  if (ticket.purchaseId !== null) {
    return { kind: "purchase", id: ticket.purchaseId };
  }
  const offerId = ticket.offerId ?? ticket.reissuedOfferId;
  if (offerId !== null) {
    return { kind: "offer", id: offerId };
  }
  if (ticket.registrationId !== null) {
    return { kind: "registration", id: ticket.registrationId };
  }
  throw new TicketWithoutHolderError(ticket.id);
}

/** Un billet sans inscription, commande ni offre : la base le refuse, le code ne l'attend pas. */
export class TicketWithoutHolderError extends TechnicalError {
  constructor(ticketId: string) {
    super(
      "folie_event.tickets.without_holder",
      `Le billet ${ticketId} n'est rattaché ni à une inscription, ni à une commande, ni à une offre : aucun e-mail ne part pour lui. Signalez-le à l'équipe technique.`,
    );
  }
}

/** Ce billet est-il à ce détenteur ? Un jeton n'ouvre que les billets de son détenteur. */
export function isHeldBy(ticket: TicketSnapshot, holder: TicketHolder): boolean {
  const own = holderOfTicket(ticket);
  return own.kind === holder.kind && own.id === holder.id;
}

/** Un texte du billet dans cette langue ; le français, faute de traduction. */
export function ticketTextIn(text: TicketText, language: "fr" | "en"): string {
  return language === "en" ? (text.en ?? text.fr) : text.fr;
}
