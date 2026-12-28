import { SeatReturn } from "../../seats/domain/seat-claim.js";
import type { TicketSnapshot } from "./ticket.js";

/**
 * Les places que des billets annulés rendent, une {@link SeatReturn} par
 * séance, ses tarifs comptés — et parmi elles les places payées, qui sortent
 * aussi du rang de l'échelle : une écriture par séance plutôt qu'une par
 * billet. Rangées par séance, comme toute prise verrouille ses lignes.
 */
export function seatReturnsOf(tickets: readonly TicketSnapshot[]): readonly SeatReturn[] {
  type Counted = { count: number; paid: number };
  const bySession = new Map<string, { legalEntityId: string; types: Map<string, Counted> }>();
  for (const { legalEntityId, sessionId, ticketTypeId, purchaseId } of tickets) {
    const held = bySession.get(sessionId) ?? { legalEntityId, types: new Map<string, Counted>() };
    const counted = held.types.get(ticketTypeId) ?? { count: 0, paid: 0 };
    held.types.set(ticketTypeId, {
      count: counted.count + 1,
      paid: counted.paid + (purchaseId === null ? 0 : 1),
    });
    bySession.set(sessionId, held);
  }
  return [...bySession.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([sessionId, { legalEntityId, types }]) =>
      SeatReturn.of({
        legalEntityId,
        sessionId,
        lines: [...types.entries()].map(([ticketTypeId, { count, paid }]) =>
          paid === 0 ? { ticketTypeId, count } : { ticketTypeId, count, paid },
        ),
      }),
    );
}
