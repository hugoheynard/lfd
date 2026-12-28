import type { EventContent } from "./event-content.js";
import { lineChanges, sayTheSame, type LineChanges } from "./line-changes.js";
import { saySession, sessionsFrom, type SessionInput } from "./session-list.js";
import { sayTicketType, ticketTypesFrom, type TicketTypeInput } from "./ticket-type-list.js";

/** Une liste renvoyée par l'écran, confrontée à celle de l'événement. */
export interface LinesEdit {
  readonly next: EventContent;
  /** `null` : elles disent la même chose. */
  readonly changes: LineChanges | null;
  /** Les mêmes lignes, à leurs identifiants près : peut-être un envoi rejoué. */
  readonly replayed: boolean;
}

export function sessionsEdit(
  content: EventContent,
  inputs: readonly SessionInput[],
  nextId: () => string,
): LinesEdit {
  const before = content.sessions;
  const sessions = sessionsFrom(before, inputs, nextId);
  return {
    next: { ...content, sessions },
    changes: lineChanges(before, sessions, saySession),
    replayed: sayTheSame(before, sessions, saySession),
  };
}

export function ticketTypesEdit(
  content: EventContent,
  inputs: readonly TicketTypeInput[],
  nextId: () => string,
): LinesEdit {
  const before = content.ticketTypes;
  const ticketTypes = ticketTypesFrom(before, inputs, nextId);
  return {
    next: { ...content, ticketTypes },
    changes: lineChanges(before, ticketTypes, sayTicketType),
    replayed: sayTheSame(before, ticketTypes, sayTicketType),
  };
}
