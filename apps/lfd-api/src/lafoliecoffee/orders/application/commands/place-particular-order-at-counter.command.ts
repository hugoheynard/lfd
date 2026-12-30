import type { CounterParticularOrderPayload } from "@lfd/backoffice-contracts";

/**
 * L'équipe du comptoir **note la commande d'un particulier**, à régler à la
 * caisse de la boutique
 * (`documentation/commandes/passation/commande-particulier-reglee-en-boutique.md`, § 4–5).
 *
 * Deux identités : `staffUserId`, celui qui saisit (posé par la porte staff),
 * et `payload.buyerUserId`, la fiche choisie à la recherche — vérifiée par le
 * handler, jamais crue.
 */
export class PlaceParticularOrderAtCounterCommand {
  constructor(
    readonly staffUserId: string,
    readonly payload: CounterParticularOrderPayload,
    /** La clé d'intention de l'écran (en-tête `Idempotency-Key`). */
    readonly intentKey: string,
    /** Le droit d'offrir (`b2b_offer_order:write`), lu en base par la porte. */
    readonly mayOfferDelivery: boolean = false,
    /** Le droit d'écrire les événements (`events:write`), lu en base par la porte. */
    readonly mayOrderForEvent: boolean = false,
    /** Le droit de passer outre la limite d'un produit, lu en base par la porte. */
    readonly exceedItemLimits: boolean = false,
  ) {}
}

/** La commande notée, et le TTC qui sera encaissé sur la caisse de la boutique. */
export interface PlaceParticularOrderAtCounterResult {
  readonly id: string;
  readonly orderNumber: string;
  readonly totalCents: number;
}
