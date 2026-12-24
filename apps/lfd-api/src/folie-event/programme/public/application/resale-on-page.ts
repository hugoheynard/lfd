import type { FolieEventLiveResaleView } from "@lfd/folie-event-contracts";

import type {
  ResaleTickets,
  ResaleTypeOnSale,
  SeatsTaken,
} from "../../../ticketing/channels/index.js";
import type { PublishedEvent } from "../../channels/index.js";
import { priceAt } from "../../event/domain/entities/price-ladder.js";
import { resolveVatRate } from "../../event/domain/entities/vat-resolution.js";
import { isResaleOffered, isResaleOver } from "../../event/domain/value-objects/resale-settings.js";

/** La page peut-elle proposer des reventes ? Sinon, la billetterie n'est pas interrogée. */
export function mayOfferResales(event: PublishedEvent, at: Date): boolean {
  return (
    event.status === "published" &&
    event.sessions.some(({ doorsAt }) => !isResaleOver(event.resale, doorsAt, at))
  );
}

/** Les tarifs visibles, au prix de leur prochaine place : le même calcul que la vente en direct. */
export function resaleTypesOf(
  event: PublishedEvent,
  taken: SeatsTaken,
  at: Date,
): readonly ResaleTypeOnSale[] {
  return event.ticketTypes
    .filter(({ hidden }) => !hidden)
    .map((type) => {
      const ladder = { basePriceCents: type.priceCents, steps: type.steps };
      const reached = taken.rankByTicketType.get(type.id) ?? 0;
      return {
        ticketTypeId: type.id,
        currentCents: priceAt(ladder, reached + 1, at).priceCents,
        vatRatePercent: resolveVatRate({ vatRate: event.vatRate }, type)?.percent ?? null,
      };
    });
}

/**
 * Les reventes que la page montre (`plan-e6.md`, § 6.3) : à une séance dont la
 * revente n'a pas fermé, et, sauf réglage contraire, quand nous n'avons plus de place.
 */
export function resalesShown(
  event: PublishedEvent,
  taken: SeatsTaken,
  resales: readonly ResaleTickets[],
  at: Date,
): readonly FolieEventLiveResaleView[] {
  return resales.filter(({ sessionId, ticketTypeId }) => {
    const session = event.sessions.find(({ id }) => id === sessionId);
    const type = event.ticketTypes.find(({ id }) => id === ticketTypeId);
    if (session === undefined || type === undefined) {
      return false;
    }
    const sessionLeft = event.soldOut
      ? 0
      : session.capacity - (taken.bySession.get(sessionId) ?? 0);
    const typeLeft =
      type.quota === null ? null : type.quota - (taken.byTicketType.get(ticketTypeId) ?? 0);
    return (
      !isResaleOver(event.resale, session.doorsAt, at) &&
      isResaleOffered(event.resale, sessionLeft, typeLeft)
    );
  });
}
