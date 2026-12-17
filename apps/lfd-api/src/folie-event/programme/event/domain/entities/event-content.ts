import { instantToLocal } from "@lfd/contracts";

import { CopyDayRequiredError, QuotaAboveCapacityError } from "../errors/event-errors.js";
import { daysBetween, instantOf, shifted } from "../value-objects/paris-moment.js";
import type { ChoiceIds } from "./event-choices.js";
import type { EventDetails } from "./event-details.js";
import {
  minutesBetween,
  sessionsFrom,
  totalCapacity,
  type Session,
  type SessionInput,
} from "./session-list.js";
import type { TicketType } from "./ticket-type-list.js";

/** Ce que l'équipe saisit : la fiche, les séances et les tarifs. */
export interface EventContent {
  readonly details: EventDetails;
  readonly sessions: readonly Session[];
  readonly ticketTypes: readonly TicketType[];
}

export interface CopyTarget {
  readonly day: string | null;
  readonly slug: string;
  readonly nextId: () => string;
}

/** Sans séance, rien à comparer : les tarifs peuvent se saisir d'abord. */
export function assertQuotasHold({ sessions, ticketTypes }: EventContent): void {
  if (sessions.length === 0) {
    return;
  }
  const capacity = totalCapacity(sessions);
  for (const { name, quota } of ticketTypes) {
    if (quota !== null && quota > capacity) {
      throw new QuotaAboveCapacityError(name.fr, quota, capacity);
    }
  }
}

/**
 * Le même contenu, ses séances et ses dates de vente décalées pour que la
 * première séance tombe `day`. Les horaires restent : 22 h reste 22 h. La date
 * d'ouverture de la page ne suit pas.
 *
 * @throws {CopyDayRequiredError} il y a des séances, et aucun jour n'est donné.
 */
export function copiedContent(
  { details, sessions, ticketTypes }: EventContent,
  to: CopyTarget,
  choices: ChoiceIds,
): EventContent {
  const days = daysUntil(sessions, to.day);
  const moved = (instant: Date | null) =>
    instant === null ? null : instantOf(shifted(instant, days));
  return {
    details: { ...details, ...choices, slug: to.slug, opensAt: null },
    sessions: sessionsFrom(
      [],
      sessions.map((session) => shiftedInput(session, days)),
      to.nextId,
    ),
    ticketTypes: ticketTypes.map((type) => ({
      ...type,
      id: to.nextId(),
      salesOpenAt: moved(type.salesOpenAt),
      salesCloseAt: moved(type.salesCloseAt),
    })),
  };
}

function daysUntil([first]: readonly Session[], day: string | null): number {
  if (first === undefined) {
    return 0;
  }
  if (day === null) {
    throw new CopyDayRequiredError();
  }
  return daysBetween(instantToLocal(first.startsAt).day, day);
}

function shiftedInput(session: Session, days: number): SessionInput {
  const { day, time } = shifted(session.startsAt, days);
  return {
    day,
    startTime: time,
    durationMinutes: minutesBetween(session.startsAt, session.endsAt),
    doorsMinutesBefore: minutesBetween(session.doorsAt, session.startsAt),
    capacity: session.capacity,
  };
}
