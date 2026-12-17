import { instantToLocal } from "@lfd/contracts";

import type { LocalizedText } from "../../shared/domain/localized-text.js";
import type { EventStatus } from "../domain/entities/event-lifecycle.js";
import type { EventOrigin } from "../domain/entities/event-origin.js";
import { minutesBetween, totalCapacity, type Session } from "../domain/entities/session-list.js";
import type { TicketType } from "../domain/entities/ticket-type-list.js";
import type { EventRecord, NamedChoice } from "../domain/ports/event.reader.js";
import type { ParisMoment } from "../domain/value-objects/paris-moment.js";

/**
 * Les événements tels que `/folie-event/admin/events` les rend. Ici et non dans
 * un paquet de contrats : aucun écran ne les lit encore (lot E1.7).
 */
export interface EventSummaryView {
  readonly id: string;
  readonly number: string;
  readonly legalEntityId: string;
  readonly title: LocalizedText;
  readonly posterUrl: string | null;
  readonly status: EventStatus;
  readonly version: number;
  readonly venue: NamedChoice | null;
  readonly theme: NamedChoice | null;
  /** Le début de la première séance, ISO ; `null` sans séance. */
  readonly startsAt: string | null;
  readonly sessionCount: number;
  readonly capacity: number;
  /** Le rendez-vous et le jour qui l'ont créé ; `null` : un événement isolé. */
  readonly origin: EventOrigin | null;
}

/** Une séance, dans les mots de la saisie, avec ses instants. */
export interface SessionView {
  readonly id: string;
  readonly day: string;
  readonly startTime: string;
  readonly durationMinutes: number;
  readonly doorsMinutesBefore: number;
  readonly capacity: number;
  readonly startsAt: string;
  readonly endsAt: string;
  /** Plus de places que le lieu n'admet de présents : permis, à signaler. */
  readonly exceedsVenue: boolean;
}

export interface TicketTypeView extends Omit<TicketType, "salesOpenAt" | "salesCloseAt"> {
  readonly salesOpenAt: ParisMoment | null;
  readonly salesCloseAt: ParisMoment | null;
}

export interface EventView extends EventSummaryView {
  readonly text: LocalizedText | null;
  readonly slug: string;
  /** Le motif, si l'événement est annulé. */
  readonly cancellationReason: string | null;
  readonly opensAt: ParisMoment | null;
  readonly sessions: readonly SessionView[];
  readonly ticketTypes: readonly TicketTypeView[];
}

export function eventSummaryView({ event, venue, theme }: EventRecord): EventSummaryView {
  return {
    id: event.id,
    number: event.number,
    legalEntityId: event.legalEntityId,
    title: event.title,
    posterUrl: event.posterUrl,
    status: event.status,
    version: event.version,
    venue: venue === null ? null : { id: venue.id, name: venue.name, archived: venue.archived },
    theme,
    startsAt: event.sessions[0]?.startsAt.toISOString() ?? null,
    sessionCount: event.sessions.length,
    capacity: totalCapacity(event.sessions),
    origin: event.origin,
  };
}

export function eventView(record: EventRecord): EventView {
  const { event, venue } = record;
  return {
    ...eventSummaryView(record),
    text: event.text,
    slug: event.slug,
    cancellationReason: event.cancellationReason,
    opensAt: localOrNull(event.opensAt),
    sessions: event.sessions.map((session) => sessionView(session, venue?.maxAttendance ?? null)),
    ticketTypes: event.ticketTypes.map((type) => ({
      ...type,
      salesOpenAt: localOrNull(type.salesOpenAt),
      salesCloseAt: localOrNull(type.salesCloseAt),
    })),
  };
}

function sessionView(session: Session, maxAttendance: number | null): SessionView {
  const { day, time } = instantToLocal(session.startsAt);
  return {
    id: session.id,
    day,
    startTime: time,
    durationMinutes: minutesBetween(session.startsAt, session.endsAt),
    doorsMinutesBefore: minutesBetween(session.doorsAt, session.startsAt),
    capacity: session.capacity,
    startsAt: session.startsAt.toISOString(),
    endsAt: session.endsAt.toISOString(),
    exceedsVenue: maxAttendance !== null && session.capacity > maxAttendance,
  };
}

function localOrNull(instant: Date | null): ParisMoment | null {
  return instant === null ? null : instantToLocal(instant);
}
