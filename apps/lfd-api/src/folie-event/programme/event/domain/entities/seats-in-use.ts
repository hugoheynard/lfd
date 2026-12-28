import {
  CapacityBelowTakenError,
  EventHasTakenSeatsError,
  FreeTicketTypeStaysFreeError,
  QuotaBelowTakenError,
  SessionHasTakenSeatsError,
  TicketTypeHasTakenSeatsError,
} from "../errors/event-errors.js";
import type { EventContent } from "./event-content.js";
import { readable } from "../value-objects/paris-moment.js";

/**
 * Les places déjà prises, par séance et par tarif, telles que la billetterie
 * les compte (`plan-e2.md`, § 7). Lues sous le verrou de l'événement : rien ne
 * se prend pendant que la fiche change. Un identifiant absent n'en a aucune.
 */
export interface SeatsInUse {
  readonly bySession: ReadonlyMap<string, number>;
  readonly byTicketType: ReadonlyMap<string, number>;
}

export const NO_SEATS_IN_USE: SeatsInUse = { bySession: new Map(), byTicketType: new Map() };

/** @throws {EventHasTakenSeatsError} au moins une place est prise. */
export function assertNoSeatsTaken(
  { sessions }: EventContent,
  inUse: SeatsInUse,
  title: string,
): void {
  const taken = sessions.reduce((sum, { id }) => sum + takenOf(inUse.bySession, id), 0);
  if (taken > 0) {
    throw new EventHasTakenSeatsError(title, taken);
  }
}

/**
 * Une séance qui a des places prises ne s'enlève pas, et sa capacité ne
 * descend pas sous ce qui est pris.
 */
export function assertSessionsHoldTaken(
  before: EventContent,
  next: EventContent,
  inUse: SeatsInUse,
): void {
  for (const session of before.sessions) {
    const taken = takenOf(inUse.bySession, session.id);
    if (taken === 0) {
      continue;
    }
    const kept = next.sessions.find(({ id }) => id === session.id);
    if (kept === undefined) {
      throw new SessionHasTakenSeatsError(readable(session.startsAt), taken);
    }
    if (kept.capacity < taken) {
      throw new CapacityBelowTakenError(readable(session.startsAt), kept.capacity, taken);
    }
  }
}

/**
 * Un tarif qui a des places prises ne s'enlève pas, son quota ne descend pas
 * sous ce qui est pris, et gratuit, il ne devient pas payant : ses inscrits ont
 * eu leur place à 0 €.
 */
export function assertTicketTypesHoldTaken(
  before: EventContent,
  next: EventContent,
  inUse: SeatsInUse,
): void {
  for (const type of before.ticketTypes) {
    const taken = takenOf(inUse.byTicketType, type.id);
    if (taken === 0) {
      continue;
    }
    const kept = next.ticketTypes.find(({ id }) => id === type.id);
    if (kept === undefined) {
      throw new TicketTypeHasTakenSeatsError(type.name.fr, taken);
    }
    if (type.priceCents === 0 && kept.priceCents > 0) {
      throw new FreeTicketTypeStaysFreeError(type.name.fr, taken);
    }
    if (kept.quota !== null && kept.quota < taken) {
      throw new QuotaBelowTakenError(kept.name.fr, kept.quota, taken);
    }
  }
}

/**
 * Ce qui reste sous une limite — la capacité d'une séance, le quota d'un
 * tarif —, jamais sous zéro : une limite baissée à l'égal des places prises
 * en laisse zéro. La page publique et l'équipe lisent le même compte.
 */
export function seatsLeft(limit: number, taken: number): number {
  return Math.max(0, limit - taken);
}

function takenOf(counts: ReadonlyMap<string, number>, id: string): number {
  return counts.get(id) ?? 0;
}
