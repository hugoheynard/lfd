import type { FolieEventPublicResaleView, FolieEventResaleTerms } from "@lfd/folie-event-contracts";
import { Injectable } from "@nestjs/common";

import {
  OpenSessions,
  priceSlices,
  ResaleRules,
  type OpenSession,
  type ResalePrice,
  type ResaleSettings,
} from "../../../programme/channels/index.js";
import { TakenSeats } from "../../channels/taken-seats.js";
import type { HolderTickets } from "../../tickets/domain/ports/holder-tickets.reader.js";
import type { TicketSnapshot } from "../../tickets/domain/ticket.js";
import { ResaleListingReader } from "../domain/ports/resale-listing.reader.js";
import { resaleRefusalOf, type ResaleListingSnapshot } from "../domain/resale-listing.js";
import { isResaleOver, resaleClosesAt, sellerReceives } from "../domain/resale-terms.js";
import { saleOfType } from "./sale-of-type.js";

/** Les conditions d'un billet : celles de l'événement, ou celles promises à son annonce. */
interface Terms {
  readonly price: ResalePrice;
  readonly askedCents: number | null;
  readonly paidCents: number;
  readonly feeCents: number;
}

/**
 * **Ce que « mes billets » dit de la revente** (`plan-e6.md`, § 6.2), billet
 * par billet : je peux le mettre en vente, il y est, et ce que j'en recevrais.
 */
@Injectable()
export class TicketResaleViews {
  constructor(
    private readonly rules: ResaleRules,
    private readonly listings: ResaleListingReader,
    private readonly sessions: OpenSessions,
    private readonly seats: TakenSeats,
  ) {}

  /** Par identifiant de billet ; un billet absent n'a rien à dire. */
  async of(
    found: HolderTickets,
    at: Date,
  ): Promise<ReadonlyMap<string, FolieEventPublicResaleView>> {
    const views = new Map<string, FolieEventPublicResaleView>();
    const paid = found.tickets.filter(
      ({ state, print }) => state === "valid" && print.mention === "paid",
    );
    if (found.holder.kind !== "purchase" || paid.length === 0) {
      return views;
    }
    const settings = await this.rules.of(found.eventId);
    if (settings === null || settings.price === null) {
      return views;
    }
    const listed = await this.listings.listedOf(paid.map(({ id }) => id));
    const ranks = (await this.seats.of([found.eventId], [found.legalEntityId])).rankByTicketType;
    for (const [sessionId, tickets] of bySession(paid)) {
      const open = await this.sessions.of(sessionId);
      if (open === null || isResaleOver(settings, open.session.doorsAt, at)) {
        continue;
      }
      for (const ticket of tickets) {
        const reached = ranks.get(ticket.ticketTypeId) ?? 0;
        const view = viewOf(ticket, listed.get(ticket.id), settings, settings.price, {
          open,
          currentCents: currentPriceOf(open, ticket.ticketTypeId, reached, at),
        });
        if (view !== null) {
          views.set(ticket.id, view);
        }
      }
    }
    return views;
  }
}

interface Sale {
  readonly open: OpenSession;
  /** Le prix de la prochaine place à ce tarif ; `null` : le tarif n'existe plus. */
  readonly currentCents: number | null;
}

function viewOf(
  ticket: TicketSnapshot,
  listing: ResaleListingSnapshot | undefined,
  settings: ResaleSettings,
  price: ResalePrice,
  { open, currentCents }: Sale,
): FolieEventPublicResaleView | null {
  const shown = (terms: Terms): FolieEventResaleTerms => ({
    price: terms.price,
    paidCents: terms.paidCents,
    feeCents: terms.feeCents,
    receivesCents: receivedNow(terms, currentCents),
    opens: settings.opens,
    closesAt: resaleClosesAt(settings, open.session.doorsAt).toISOString(),
  });
  if (listing !== undefined) {
    return { state: "listed", askedCents: listing.askedCents, terms: shown(listing) };
  }
  if (resaleRefusalOf(ticket, settings, saleOfType(open, ticket.ticketTypeId)) !== null) {
    return null;
  }
  const paidCents = ticket.print.priceCents;
  const terms = { price, askedCents: null, paidCents, feeCents: settings.feeCents };
  return { state: "allowed", terms: shown(terms) };
}

/** Ce que le vendeur recevrait si le billet partait maintenant ; `null` : à lui de fixer un prix. */
function receivedNow(terms: Terms, currentCents: number | null): number | null {
  const sale = { current: currentCents, paid: terms.paidCents, seller: terms.askedCents };
  const saleCents = sale[terms.price];
  return saleCents === null ? null : Math.max(0, sellerReceives(terms, saleCents));
}

/** La même échelle et le même rang que la garde qui facturera (`hold-pricing.ts`). */
function currentPriceOf(
  open: OpenSession,
  ticketTypeId: string,
  reached: number,
  at: Date,
): number | null {
  const type = open.ticketTypes.find(({ id }) => id === ticketTypeId);
  if (type === undefined) {
    return null;
  }
  const ladder = { basePriceCents: type.priceCents, steps: type.steps };
  return priceSlices(ladder, reached, 1, at)[0]?.priceCents ?? null;
}

function bySession(
  tickets: readonly TicketSnapshot[],
): ReadonlyMap<string, readonly TicketSnapshot[]> {
  const groups = new Map<string, TicketSnapshot[]>();
  for (const ticket of tickets) {
    groups.set(ticket.sessionId, [...(groups.get(ticket.sessionId) ?? []), ticket]);
  }
  return groups;
}
