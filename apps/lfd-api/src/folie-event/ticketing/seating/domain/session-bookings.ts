import type { SeatingBooking } from "../../../../seating/channels/subjects/index.js";

/** À qui est un billet. L'offre est l'offre RACINE : un report ne la change pas ; un don, si. */
export type TicketOrigin = "purchase" | "registration" | "offer" | "transfer";

/** Un billet vivant d'une séance : valable, ou déjà entré. */
export interface SeatableTicket {
  readonly id: string;
  readonly origin: { readonly kind: TicketOrigin; readonly id: string };
  /** L'acheteur, l'inscrit ou l'invité. */
  readonly holderName: string;
  /** Qui vient ; `null` : personne n'est nommé. */
  readonly attendeeName: string | null;
  /** Avance quand une autre personne prend le billet. */
  readonly attendeeRev: number;
  readonly ticketTypeId: string;
}

/** La référence d'une réservation, la même pour ses billets et pour le lien de son détenteur. */
export function bookingRefOf({ kind, id }: SeatableTicket["origin"]): string {
  return `${kind}:${id}`;
}

/**
 * Les réservations du plan de table : les billets d'une même commande,
 * inscription ou offre, et chaque billet donné à part. Leur référence survit à un report, celle du billet non.
 */
export function bookingsOf(tickets: readonly SeatableTicket[]): readonly SeatingBooking[] {
  const byRef = new Map<string, SeatableTicket[]>();
  for (const ticket of tickets) {
    const ref = bookingRefOf(ticket.origin);
    byRef.set(ref, [...(byRef.get(ref) ?? []), ticket]);
  }
  return [...byRef].map(([ref, own]) => ({
    ref,
    name: own[0]?.holderName ?? "",
    guests: own.map(({ id, attendeeName, attendeeRev, ticketTypeId }) => ({
      ref: id,
      name: attendeeName,
      categoryId: ticketTypeId,
      personRev: attendeeRev,
    })),
  }));
}
