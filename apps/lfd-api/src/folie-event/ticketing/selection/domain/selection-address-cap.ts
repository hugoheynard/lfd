import type { SeatHold } from "./seat-hold.js";
import type { HoldInput } from "./selection.js";

/**
 * Le plafond par adresse se juge sur TOUTE la sélection (`plan-e4.md`, § 5.2) :
 * ce qu'elle tient déjà à la séance, plus ce que l'adresse tient ailleurs,
 * plus ce qui est demandé.
 */
export function exceedsAddressCap(
  liveHolds: readonly SeatHold[],
  { sessionId, priced, maxPerAddress, heldElsewhere }: HoldInput,
): boolean {
  const wanted = new Map<string, number>();
  const add = (ticketTypeId: string, count: number) =>
    wanted.set(ticketTypeId, (wanted.get(ticketTypeId) ?? 0) + count);
  for (const hold of liveHolds) {
    if (hold.sessionId === sessionId) add(hold.ticketTypeId, hold.count);
  }
  for (const seats of priced) add(seats.ticketTypeId, seats.count);
  return [...wanted.entries()].some(([ticketTypeId, count]) => {
    const cap = maxPerAddress.get(ticketTypeId);
    return cap !== undefined && count + (heldElsewhere.get(ticketTypeId) ?? 0) > cap;
  });
}
