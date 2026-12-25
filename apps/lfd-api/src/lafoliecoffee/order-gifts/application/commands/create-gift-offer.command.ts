import type { GiftOfferTermsInput } from "../../domain/entities/gift-offer.js";

/** **Créer une offre cadeau.** */
export class CreateGiftOfferCommand {
  constructor(
    readonly terms: GiftOfferTermsInput,
    /** L'identité staff, résolue par le guard. */
    readonly staffUserId: string,
    /** La clé que l'écran a fabriquée pour ce geste : un envoi rejoué n'en crée qu'une. */
    readonly intentKey: string,
  ) {}
}
