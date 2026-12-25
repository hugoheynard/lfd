import type { GiftOfferPayload } from "@lfd/backoffice-contracts";

import type { GiftOfferTermsInput } from "../domain/entities/gift-offer.js";

/** Le contrat vers l'agrégat : il a déjà vérifié que les instants sont des ISO avec décalage. */
export function termsOf(payload: GiftOfferPayload): GiftOfferTermsInput {
  return {
    ...payload,
    startsAt: new Date(payload.startsAt),
    endsAt: payload.endsAt === null ? null : new Date(payload.endsAt),
  };
}
