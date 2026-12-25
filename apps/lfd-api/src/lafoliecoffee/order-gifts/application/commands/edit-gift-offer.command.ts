import type { GiftOfferTermsInput } from "../../domain/entities/gift-offer.js";

/** **Réécrire une offre cadeau** — ses termes entiers. */
export class EditGiftOfferCommand {
  constructor(
    readonly offerId: string,
    readonly terms: GiftOfferTermsInput,
  ) {}
}
