import { SeatReturn } from "../../seats/domain/seat-claim.js";
import type { TicketSnapshot } from "./ticket.js";

/**
 * Les places que des billets annulés rendent, une {@link SeatReturn} par
 * séance, ses tarifs comptés : une écriture par séance plutôt qu'une par
 * billet. Rangées par séance, comme toute prise verrouille ses lignes.
 */
export function seatReturnsOf(tickets: readonly TicketSnapshot[]): readonly SeatReturn[] {
  const bySession = new Map<string, { legalEntityId: string; types: Map<string, number> }>();
  for (const { legalEntityId, sessionId, ticketTypeId } of tickets) {
    const held = bySession.get(sessionId) ?? { legalEntityId, types: new Map<string, number>() };
    held.types.set(ticketTypeId, (held.types.get(ticketTypeId) ?? 0) + 1);
    bySession.set(sessionId, held);
  }
  return [...bySession.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([sessionId, { legalEntityId, types }]) =>
      SeatReturn.of({
        legalEntityId,
        sessionId,
        lines: [...types.entries()].map(([ticketTypeId, count]) => ({ ticketTypeId, count })),
      }),
    );
}
