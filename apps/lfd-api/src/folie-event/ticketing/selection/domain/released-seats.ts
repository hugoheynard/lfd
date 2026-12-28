import { SeatReturn } from "../../seats/domain/seat-claim.js";
import type { SeatHold } from "./seat-hold.js";

/**
 * Les places que des gardes rendues remettent à la vente : une
 * {@link SeatReturn} par séance, ses tarifs comptés, rangées par séance comme
 * toute prise verrouille ses lignes.
 */
export function seatReturnsOfHolds(
  legalEntityId: string,
  holds: readonly SeatHold[],
): readonly SeatReturn[] {
  const bySession = new Map<string, Map<string, number>>();
  for (const { sessionId, ticketTypeId, count } of holds) {
    const types = bySession.get(sessionId) ?? new Map<string, number>();
    types.set(ticketTypeId, (types.get(ticketTypeId) ?? 0) + count);
    bySession.set(sessionId, types);
  }
  return [...bySession.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([sessionId, types]) =>
      SeatReturn.of({
        legalEntityId,
        sessionId,
        lines: [...types.entries()].map(([ticketTypeId, count]) => ({ ticketTypeId, count })),
      }),
    );
}
