import type {
  FolieEventPublicAvailabilityView,
  FolieEventPublicEventSummaryView,
  FolieEventPublicEventView,
} from "./public-event.views.js";

import type { SeatsTaken } from "../../../ticketing/channels/index.js";
import type { PublishedEvent } from "../../channels/index.js";
import { seatsLeft } from "../../event/domain/entities/seats-in-use.js";

/** `null` : aucune séance à venir, et l'événement n'entre pas dans la liste. */
export function publicSummaryView(
  event: PublishedEvent,
  at: Date,
): FolieEventPublicEventSummaryView | null {
  const next = event.sessions.find(({ startsAt }) => startsAt > at);
  if (next === undefined) {
    return null;
  }
  const { venue } = event;
  return {
    slug: event.slug,
    title: event.title,
    posterUrl: event.posterUrl,
    startsAt: next.startsAt.toISOString(),
    venue: venue === null ? null : { name: venue.name, city: venue.city },
  };
}

export function publicEventView(event: PublishedEvent): FolieEventPublicEventView {
  return {
    slug: event.slug,
    status: event.status,
    title: event.title,
    text: event.text,
    posterUrl: event.posterUrl,
    venue: event.venue,
    sessions: event.sessions.map(({ id, doorsAt, startsAt, endsAt }) => ({
      id,
      doorsAt: doorsAt.toISOString(),
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    })),
    ticketTypes: event.ticketTypes.map((type) => ({
      id: type.id,
      name: type.name,
      priceCents: type.priceCents,
      maxPerOrder: type.maxPerOrder,
      salesOpenAt: type.salesOpenAt?.toISOString() ?? null,
      salesCloseAt: type.salesCloseAt?.toISOString() ?? null,
    })),
  };
}

/**
 * Ce qui reste : la capacité ou le quota du programme, moins le compte de la
 * billetterie, jamais sous zéro (une capacité baissée à l'égal des places
 * prises en laisse zéro).
 */
export function availabilityView(
  { sessions, ticketTypes }: PublishedEvent,
  taken: SeatsTaken,
): FolieEventPublicAvailabilityView {
  return {
    sessions: sessions.map(({ id, capacity }) => ({
      id,
      remaining: seatsLeft(capacity, taken.bySession.get(id) ?? 0),
    })),
    ticketTypes: ticketTypes.map(({ id, quota }) => ({
      id,
      remaining: quota === null ? null : seatsLeft(quota, taken.byTicketType.get(id) ?? 0),
    })),
  };
}
