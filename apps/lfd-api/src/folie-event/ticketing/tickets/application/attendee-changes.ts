import type { GuestFact } from "../../shared/application/guest-desk.js";
import type { TicketRepository } from "../domain/ports/ticket.repository.js";
import type { Ticket } from "../domain/ticket.js";

/** Un geste sur la personne d'un billet, et ses refus dans les mots de qui le fait. */
export interface AttendeeChange {
  /** `null` : hors du mur, inconnu, ou pas à ce lien. */
  readonly load: () => Promise<Ticket | null>;
  /** `false` : rien ne change. Rejoué sur le billet relu si quelqu'un est passé avant. */
  readonly change: (ticket: Ticket) => boolean;
  readonly missing: () => Error;
  readonly moved: () => Error;
}

/**
 * L'écriture conditionnelle que partagent l'équipe, l'acheteur et le convive. Le
 * billet touché pendant le geste se relit : annulé ou entré, il le dit ; déjà dans
 * l'état voulu, il n'y a rien à refaire.
 *
 * @returns le billet écrit ; `null` : rien n'a changé.
 */
export async function changeAttendee(
  tickets: TicketRepository,
  { load, change, missing, moved }: AttendeeChange,
): Promise<Ticket | null> {
  const ticket = await load();
  if (ticket === null) {
    throw missing();
  }
  const seen = ticket.snapshot();
  if (!change(ticket)) {
    return null;
  }
  if (await tickets.saveAttendee(ticket, seen)) {
    return ticket;
  }
  const now = await load();
  if (now !== null && change(now)) {
    throw moved();
  }
  return null;
}

/** Un billet est attribué ou ne l'est plus ; jamais à qui. */
export function attributedFact(ticket: Ticket): GuestFact {
  const { code, eventId, attendeeName } = ticket.snapshot();
  return ticketFact(ticket, "folie_event_ticket.attributed", {
    eventId,
    code,
    attributed: attendeeName !== null,
  });
}

/** Un lien de convive est refait ; ni le jeton, ni pour qui. */
export function guestLinkFact(ticket: Ticket): GuestFact {
  const { eventId } = ticket.snapshot();
  return ticketFact(ticket, "folie_event_ticket.guest_link_renewed", { eventId });
}

function ticketFact(
  ticket: Ticket,
  type: GuestFact["type"],
  details: GuestFact["details"],
): GuestFact {
  const { id, legalEntityId, print } = ticket.snapshot();
  return {
    type,
    subjectType: "folie_event_ticket",
    subjectId: id,
    subjectLabel: print.eventTitle.fr,
    legalEntityId,
    details,
  };
}
