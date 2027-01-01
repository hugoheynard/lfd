import { Injectable } from "@nestjs/common";

import type {
  FolieEventVenue as VenueRow,
  Prisma,
} from "../../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  PublishedEvents,
  type PublishedEvent,
  type PublishedEventStatus,
} from "../../channels/published-events.js";
import { salesEndAt } from "../domain/value-objects/late-sales.js";
import { toSnapshot, WITH_PARTS, type EventWithParts } from "./event.mapper.js";
import { shownPosterColor, THEME_COLOR, type PosterColorRow } from "./poster-color-column.js";

const VISIBLE: readonly PublishedEventStatus[] = ["published", "paused", "cancelled"];
const WITH_VENUE = {
  ...WITH_PARTS,
  venue: true,
  theme: THEME_COLOR,
} satisfies Prisma.FolieEventEventInclude;

type PublicRow = EventWithParts & PosterColorRow & { readonly venue: VenueRow | null };

@Injectable()
export class PrismaPublishedEvents extends PublishedEvents {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async upcoming(at: Date): Promise<readonly PublishedEvent[]> {
    const rows = await this.prisma.folieEventEvent.findMany({
      where: {
        status: "published",
        AND: [pageOpen(at), stillSelling(at)],
      },
      include: WITH_VENUE,
    });
    return rows.map(toPublished).sort(byNextSession(at));
  }

  async bySlug(slug: string, at: Date): Promise<PublishedEvent | null> {
    const held = await this.prisma.folieEventEventSlug.findUnique({
      where: { slug },
      select: { eventId: true },
    });
    if (held === null) {
      return null;
    }
    const row = await this.prisma.folieEventEvent.findFirst({
      where: { id: held.eventId, status: { in: [...VISIBLE] }, ...pageOpen(at) },
      include: WITH_VENUE,
    });
    return row === null ? null : toPublished(row);
  }

  async addresses(at: Date): Promise<readonly string[]> {
    const rows = await this.prisma.folieEventEventSlug.findMany({
      where: { event: { status: { in: [...VISIBLE] }, ...pageOpen(at) } },
      select: { slug: true },
      orderBy: { slug: "asc" },
    });
    return rows.map(({ slug }) => slug);
  }
}

function pageOpen(at: Date): Prisma.FolieEventEventWhereInput {
  return { OR: [{ opensAt: null }, { opensAt: { lte: at } }] };
}

/** Une séance à venir, ou en cours quand on peut encore y venir : la règle de `salesEndAt`. */
function stillSelling(at: Date): Prisma.FolieEventEventWhereInput {
  return {
    OR: [
      { sessions: { some: { archivedAt: null, startsAt: { gt: at } } } },
      { sellsAfterStart: true, sessions: { some: { archivedAt: null, endsAt: { gt: at } } } },
    ],
  };
}

function toPublished(row: PublicRow): PublishedEvent {
  const event = toSnapshot(row);
  const { venue } = row;
  return {
    id: event.id,
    legalEntityId: event.legalEntityId,
    slug: event.slug,
    status: visibleStatus(event.status),
    title: event.title,
    text: event.text,
    posterUrl: event.posterUrl,
    posterColor: shownPosterColor(row),
    minimumAge: event.minimumAge,
    entryConditions: event.entryConditions,
    sellsAfterStart: event.sellsAfterStart,
    soldOut: event.soldOut,
    partnerLogos: event.partnerLogos,
    venue:
      venue === null
        ? null
        : {
            name: venue.name,
            line1: venue.line1,
            line2: venue.line2,
            postalCode: venue.postalCode,
            city: venue.city,
            countryCode: venue.countryCode,
          },
    sessions: event.sessions,
    ticketTypes: event.ticketTypes,
    vatRate: event.payment.vatRate,
    resale: event.resale,
  };
}

/** La requête ne rend que des états visibles : un autre serait une ligne lue de travers. */
function visibleStatus(status: string): PublishedEventStatus {
  const found = VISIBLE.find((visible) => visible === status);
  if (found === undefined) {
    throw new CorruptedRecordError("folie_event.event.status");
  }
  return found;
}

function byNextSession(at: Date) {
  const next = (event: PublishedEvent) =>
    event.sessions.find((session) => salesEndAt(event, session) > at)?.startsAt.getTime() ?? 0;
  return (a: PublishedEvent, b: PublishedEvent) =>
    next(a) - next(b) || a.slug.localeCompare(b.slug);
}
