import type { GiftOffer, GiftOfferSnapshot } from "../../domain/entities/gift-offer.js";
import { GiftOfferNotFoundError } from "../../domain/errors/gift-offer-errors.js";
import type { GiftOfferRepository } from "../../domain/ports/gift-offer.repository.js";

/** @throws {GiftOfferNotFoundError} À appeler dans l'unité de travail du geste. */
export async function requireLockedOffer(
  offers: GiftOfferRepository,
  id: string,
): Promise<GiftOffer> {
  const offer = await offers.lock(id);
  if (offer === null) {
    throw new GiftOfferNotFoundError(id);
  }
  return offer;
}

/**
 * Ce que le journal garde et compare. Les dates en TEXTE : `changesBetween`
 * compare les objets par leurs clés, et une `Date` n'en a aucune.
 */
export function journalTerms(snapshot: GiftOfferSnapshot) {
  return {
    itemSku: snapshot.itemSku,
    rule: snapshot.rule,
    orderLimit: snapshot.orderLimit,
    maxGifts: snapshot.maxGifts,
    audience: snapshot.audience,
    operationKey: snapshot.operationKey,
    startsAt: snapshot.startsAt.toISOString(),
    endsAt: snapshot.endsAt?.toISOString() ?? null,
  };
}
