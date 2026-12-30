import type { CounterParticularOrderEstimatePayload } from "@lfd/backoffice-contracts";

/**
 * **Ce que la commande d'un particulier notée au comptoir coûterait**, si on
 * la passait maintenant — composée par la même préparation que la passation
 * (`commande-particulier-reglee-en-boutique.md`, § 5). `staffUserId`
 * vient de la porte, comme pour la passation.
 */
export class EstimateParticularOrderAtCounterQuery {
  constructor(
    readonly staffUserId: string,
    readonly payload: CounterParticularOrderEstimatePayload,
    /** Le droit d'offrir (`b2b_offer_order:write`), lu en base par la porte. */
    readonly mayOfferDelivery: boolean = false,
    /** Le droit d'écrire les événements (`events:write`), lu en base par la porte. */
    readonly mayOrderForEvent: boolean = false,
    /** Le droit de passer outre la limite d'un produit, lu en base par la porte. */
    readonly exceedItemLimits: boolean = false,
  ) {}
}
