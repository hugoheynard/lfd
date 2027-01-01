import type {
  FolieEventLiveSaleView,
  FolieEventLiveTicketTypeView,
  FolieEventPublicEventSummaryView,
  FolieEventPublicEventView,
  FolieEventTeaserSaleView,
} from "@lfd/folie-event-contracts";

import type { SeatsTaken } from "../../../ticketing/channels/index.js";
import type { PublishedEvent } from "../../channels/index.js";
import { nextPrice, priceAt } from "../../event/domain/entities/price-ladder.js";
import { seatsLeft } from "../../event/domain/entities/seats-in-use.js";
import type { TicketType } from "../../event/domain/entities/ticket-type-list.js";
import { salesEndAt } from "../../event/domain/value-objects/late-sales.js";

/** `null` : aucune séance à venir, et l'événement n'entre pas dans la liste. */
export function publicSummaryView(
  event: PublishedEvent,
  at: Date,
): FolieEventPublicEventSummaryView | null {
  const next = event.sessions.find((session) => salesEndAt(event, session) > at);
  if (next === undefined) {
    return null;
  }
  const { venue } = event;
  return {
    slug: event.slug,
    title: event.title,
    posterUrl: event.posterUrl,
    posterColor: event.posterColor,
    startsAt: next.startsAt.toISOString(),
    venue: venue === null ? null : { name: venue.name, city: venue.city },
  };
}

/** Un tarif caché n'existe pas pour le public : il s'ouvre par un code (`plan-e4.md`, § 5.6). */
function shown({ ticketTypes }: PublishedEvent): readonly TicketType[] {
  return ticketTypes.filter(({ hidden }) => !hidden);
}

/** La page, qui se garde en cache et s'écrit dans le HTML : ni prix, ni places. */
export function publicEventView(event: PublishedEvent): FolieEventPublicEventView {
  return {
    slug: event.slug,
    status: event.status,
    title: event.title,
    text: event.text,
    posterUrl: event.posterUrl,
    posterColor: event.posterColor,
    minimumAge: event.minimumAge,
    entryConditions: event.entryConditions,
    partners: event.partnerLogos,
    venue: event.venue,
    sessions: event.sessions.map(({ id, doorsAt, startsAt, endsAt }) => ({
      id,
      doorsAt: doorsAt.toISOString(),
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    })),
    ticketTypes: shown(event).map((type) => ({
      id: type.id,
      name: type.name,
      maxPerOrder: type.maxPerOrder,
      salesOpenAt: type.salesOpenAt?.toISOString() ?? null,
      salesCloseAt: type.salesCloseAt?.toISOString() ?? null,
    })),
  };
}

/**
 * La vente à l'instant `at`. Ce qui reste : la capacité ou le quota du
 * programme, moins le compte de la billetterie, jamais sous zéro. Le prix : la
 * même échelle et le même rang que la garde qui le facturera
 * (`hold-pricing.ts`), lus pour la place suivante.
 */
export function liveSaleView(
  event: PublishedEvent,
  taken: SeatsTaken,
  at: Date,
): Omit<FolieEventLiveSaleView, "resales"> {
  const published = event.status === "published";
  return {
    status: event.status,
    sessions: event.sessions.map((session) => ({
      id: session.id,
      // Déclaré complet, il l'est pour le public : la page le dit comme un plein.
      remaining: event.soldOut
        ? 0
        : seatsLeft(session.capacity, taken.bySession.get(session.id) ?? 0),
      open: published && salesEndAt(event, session) > at,
    })),
    ticketTypes: shown(event).map((type) => liveTicketType(type, taken, published, at)),
  };
}

/**
 * La même vente, réduite à ce qu'une carte montre. Bâtie sur `liveSaleView` :
 * l'accueil ne peut pas annoncer un autre prix que la page.
 */
export function teaserSaleView(
  event: PublishedEvent,
  taken: SeatsTaken,
  at: Date,
): FolieEventTeaserSaleView {
  const { sessions, ticketTypes } = liveSaleView(event, taken, at);
  const open = sessions.filter((session) => session.open);
  const onSale = ticketTypes.filter((type) => type.onSale);
  const seats = open.some(({ remaining }) => remaining > 0);
  const takeable = seats ? onSale.filter(({ remaining }) => remaining !== 0) : [];
  const prices = takeable.map(({ priceCents }) => priceCents);
  const from = prices.length === 0 ? null : Math.min(...prices);
  return {
    slug: event.slug,
    state: from !== null ? "open" : open.length > 0 && onSale.length > 0 ? "sold_out" : "closed",
    fromPriceCents: from,
    mayCostMore:
      from !== null &&
      takeable.some((type) => type.priceCents !== from || type.nextPriceCents !== null),
  };
}

function liveTicketType(
  type: TicketType,
  taken: SeatsTaken,
  published: boolean,
  at: Date,
): FolieEventLiveTicketTypeView {
  const { id, quota, salesOpenAt, salesCloseAt } = type;
  const ladder = { basePriceCents: type.priceCents, steps: type.steps };
  const reached = taken.rankByTicketType.get(id) ?? 0;
  const next = nextPrice(ladder, reached, at);
  return {
    id,
    priceCents: priceAt(ladder, reached + 1, at).priceCents,
    leftAtPrice: next?.after ?? null,
    nextPriceCents: next?.priceCents ?? null,
    remaining: quota === null ? null : seatsLeft(quota, taken.byTicketType.get(id) ?? 0),
    onSale:
      published &&
      (salesOpenAt === null || salesOpenAt <= at) &&
      (salesCloseAt === null || salesCloseAt > at),
  };
}
