import type { GiftOfferState, GiftOfferView } from "@lfd/backoffice-contracts";

import type { GiftOffer } from "../../domain/entities/gift-offer.js";
import type { GiftOfferStanding } from "../../domain/ports/gift-engagements.reader.js";

/** L'offre telle que l'équipe la lit, son état jugé à `now`. */
export function giftOfferView(
  offer: GiftOffer,
  standing: GiftOfferStanding,
  itemName: string | null,
  now: Date,
): GiftOfferView {
  const { startsAt, endsAt, pausedAt, archivedAt, createdAt, ...terms } = offer.snapshot();
  return {
    ...terms,
    itemName,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt?.toISOString() ?? null,
    pausedAt: pausedAt?.toISOString() ?? null,
    archivedAt: archivedAt?.toISOString() ?? null,
    createdAt: createdAt.toISOString(),
    state: stateOf(offer, standing, now),
    tally: {
      engagedOrders: standing.orders,
      paidOrders: standing.paidOrders,
      remainingOrders: offer.remainingOrders(standing),
      engagedGifts: standing.gifts,
      remainingGifts: offer.remainingGifts(standing),
    },
  };
}

function stateOf(offer: GiftOffer, standing: GiftOfferStanding, now: Date): GiftOfferState {
  const { archivedAt, pausedAt, startsAt, endsAt } = offer.snapshot();
  if (archivedAt !== null) {
    return "archived";
  }
  if (pausedAt !== null) {
    return "paused";
  }
  if (now.getTime() < startsAt.getTime()) {
    return "scheduled";
  }
  if (endsAt !== null && now.getTime() >= endsAt.getTime()) {
    return "ended";
  }
  return offer.isExhausted(standing) ? "exhausted" : "open";
}
