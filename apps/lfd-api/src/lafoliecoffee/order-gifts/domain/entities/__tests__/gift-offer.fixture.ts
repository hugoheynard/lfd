import { GiftOffer, type GiftEngagement, type GiftOfferTermsInput } from "../gift-offer.js";

/** Les dates ne se comparent qu'entre elles et à {@link NOW} : aucune horloge. */
export const NOW = new Date(Date.UTC(2030, 0, 10));
export const BEFORE = new Date(Date.UTC(2030, 0, 1));
export const AFTER = new Date(Date.UTC(2030, 0, 20));

export const OPERATION = "galette-2030";
export const CIDER = "CID-1";
export const GALETTE = "GAL-1";
export const BREAD = "PAI-1";

export function terms(over: Partial<GiftOfferTermsInput> = {}): GiftOfferTermsInput {
  return {
    itemSku: CIDER,
    rule: "per_item",
    orderLimit: 2,
    maxGifts: null,
    audience: "public",
    operationKey: OPERATION,
    startsAt: BEFORE,
    endsAt: null,
    ...over,
  };
}

/** Une offre ouverte à {@link NOW} aux particuliers, sauf mention contraire. */
export function giftOffer(over: Partial<GiftOfferTermsInput> = {}, id = "offer_1"): GiftOffer {
  return GiftOffer.create({ id, createdBy: "staff_1", createdAt: BEFORE }, terms(over));
}

export function engaged(orders: number, gifts = orders): GiftEngagement {
  return { orders, gifts };
}

export function line(sku: string, quantity: number, saleUnit?: "weight") {
  return saleUnit === undefined ? { sku, quantity } : { sku, quantity, saleUnit };
}
