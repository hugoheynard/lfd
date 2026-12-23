import type { FolieEventGuestsPageView, FolieEventGuestView } from "./guest.views.js";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyWalls, OfferQuotas } from "../../../programme/channels/index.js";
import { GuestsEventNotFoundError } from "../domain/guest-errors.js";
import { GuestListReader, type Guest } from "../domain/ports/guest-list.reader.js";

export interface GuestListFilters {
  /** Un morceau du nom ou de l'e-mail ; `null` : tous. */
  readonly text: string | null;
  readonly offset: number;
  readonly limit: number;
}

export class ListEventGuestsQuery {
  constructor(
    readonly eventId: string,
    readonly filters: GuestListFilters,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Les inscrits d'un événement** pour l'équipe (`plan-e2.md`, § 8.2) : les
 * inscriptions, les commandes payées et les billets offerts, avec noms, e-mails et billets. Le mur
 * entre sociétés est celui du programme : l'événement se cherche dans les
 * sociétés de la personne, et la liste se lit dans la sienne.
 */
@QueryHandler(ListEventGuestsQuery)
export class ListEventGuestsHandler implements IQueryHandler<
  ListEventGuestsQuery,
  FolieEventGuestsPageView
> {
  constructor(
    private readonly scopes: CompanyWalls,
    private readonly events: OfferQuotas,
    private readonly guests: GuestListReader,
  ) {}

  /** @throws {GuestsEventNotFoundError} l'événement n'existe pas, ou est hors du mur. */
  async execute({
    eventId,
    filters,
    staffUserId,
  }: ListEventGuestsQuery): Promise<FolieEventGuestsPageView> {
    const scope = await this.scopes.of(staffUserId);
    const event = await this.events.of(eventId, scope.legalEntityIds);
    if (event === null) {
      throw new GuestsEventNotFoundError();
    }
    const { guests, total } = await this.guests.page({
      eventId: event.eventId,
      legalEntityId: event.legalEntityId,
      ...filters,
    });
    return { items: guests.map(guestView), total, offset: filters.offset, limit: filters.limit };
  }
}

function guestView({ kind, id, name, email, at, purchase, tickets }: Guest): FolieEventGuestView {
  return {
    kind,
    id,
    name,
    email,
    at: at.toISOString(),
    purchase,
    tickets: tickets.map((ticket) => ({
      id: ticket.id,
      code: ticket.code,
      sessionId: ticket.sessionId,
      startsAt: ticket.startsAt.toISOString(),
      ticketTypeId: ticket.ticketTypeId,
      ticketTypeName: ticket.ticketTypeName,
      state: ticket.state,
      cancelledAt: ticket.cancelledAt?.toISOString() ?? null,
      enteredAt: ticket.enteredAt?.toISOString() ?? null,
      given: ticket.given,
      resold: ticket.resold,
      holder: ticket.holder,
      attendee: ticket.attendee,
    })),
  };
}
