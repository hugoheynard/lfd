import type {
  FolieEventEventSummaryView,
  FolieEventEventView,
  FolieEventSessionView,
} from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";

import { minutesBetween, totalCapacity, type Session } from "../domain/entities/session-list.js";
import type { EventRecord } from "../domain/ports/event.reader.js";
import type { ParisMoment } from "../domain/value-objects/paris-moment.js";

export function eventSummaryView({ event, venue, theme }: EventRecord): FolieEventEventSummaryView {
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

export function eventView(record: EventRecord): FolieEventEventView {
  const { event, venue } = record;
  return {
    ...eventSummaryView(record),
    text: event.text,
    slug: event.slug,
    cancellationReason: event.cancellationReason,
    opensAt: localOrNull(event.opensAt),
    sessions: event.sessions.map((session) => sessionView(session, venue?.maxAttendance ?? null)),
    // Taux, bornes, « caché » et échelle n'y sont pas : aucun écran ne les lit encore,
    // et l'écran renvoie la liste telle qu'il la reçoit.
    ticketTypes: event.ticketTypes.map(({ id, name, priceCents, quota, maxPerOrder, ...type }) => ({
      id,
      name,
      priceCents,
      quota,
      maxPerOrder,
      salesOpenAt: localOrNull(type.salesOpenAt),
      salesCloseAt: localOrNull(type.salesCloseAt),
    })),
    offerQuota: event.offerQuota,
    buyerRefundHoursBefore: event.buyerRefundHoursBefore,
    reportsToSibil: event.reportsToSibil,
  };
}

function sessionView(session: Session, maxAttendance: number | null): FolieEventSessionView {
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
