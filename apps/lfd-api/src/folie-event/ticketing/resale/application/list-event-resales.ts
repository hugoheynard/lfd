import type { FolieEventResalesPageView, FolieEventResaleView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyWalls, OfferQuotas } from "../../../programme/channels/index.js";
import { GuestsEventNotFoundError } from "../../guests/domain/guest-errors.js";
import { EventResalesReader, type EventResale } from "../domain/ports/event-resales.reader.js";

export class ListEventResalesQuery {
  constructor(
    readonly eventId: string,
    readonly page: { readonly offset: number; readonly limit: number },
    readonly staffUserId: string,
  ) {}
}

/**
 * **Les reventes d'un événement** (`plan-e6.md`, § 6.6) : qui vend, à quelles
 * conditions, qui a acheté, et si le vendeur est remboursé. Le mur entre sociétés
 * est celui de la liste des inscrits : l'événement se cherche dans les sociétés de
 * la personne, la liste se lit dans la sienne.
 */
@QueryHandler(ListEventResalesQuery)
export class ListEventResalesHandler implements IQueryHandler<
  ListEventResalesQuery,
  FolieEventResalesPageView
> {
  constructor(
    private readonly scopes: CompanyWalls,
    private readonly events: OfferQuotas,
    private readonly resales: EventResalesReader,
  ) {}

  /** @throws {GuestsEventNotFoundError} l'événement n'existe pas, ou est hors du mur. */
  async execute({
    eventId,
    page,
    staffUserId,
  }: ListEventResalesQuery): Promise<FolieEventResalesPageView> {
    const scope = await this.scopes.of(staffUserId);
    const event = await this.events.of(eventId, scope.legalEntityIds);
    if (event === null) {
      throw new GuestsEventNotFoundError();
    }
    const { resales, total } = await this.resales.page({
      eventId: event.eventId,
      legalEntityId: event.legalEntityId,
      ...page,
    });
    return { items: resales.map(viewOf), total, ...page };
  }
}

function viewOf({ listing, ...resale }: EventResale): FolieEventResaleView {
  const { id, state, price, askedCents, paidCents, feeCents, sale } = listing;
  return {
    id,
    state,
    sellerName: resale.sellerName,
    sellerEmail: resale.sellerEmail,
    ticketCode: resale.ticketCode,
    ticketTypeName: resale.ticketTypeName,
    startsAt: resale.startsAt.toISOString(),
    price,
    askedCents,
    paidCents,
    feeCents,
    listedAt: listing.listedAt.toISOString(),
    settledAt: listing.settledAt?.toISOString() ?? null,
    heldUntil: resale.heldUntil?.toISOString() ?? null,
    sale:
      sale === null
        ? null
        : {
            buyerName: resale.buyerName ?? "",
            soldCents: sale.soldCents,
            dueCents: sale.dueCents,
            refunded: resale.refunded,
          },
  };
}
