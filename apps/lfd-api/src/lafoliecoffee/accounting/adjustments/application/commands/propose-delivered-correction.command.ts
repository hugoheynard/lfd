import type { DeliveredCorrectionReasonCode, DeliveredCorrectionSeenView } from "@lfd/contracts";

/**
 * **« Corriger le livré »** — proposer ce qui est vraiment parti d'une
 * commande remise, qu'une autre personne validera
 * (`plan-pointage-avant-facture.md`, §§ 33 et 34). Rien n'est corrigé ici.
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte — jamais du corps.
 */
export class ProposeDeliveredCorrectionCommand {
  constructor(
    readonly orderId: string,
    readonly staffUserId: string,
    /** La clé d'intention de l'écran (en-tête `Idempotency-Key`). */
    readonly intentKey: string,
    /** Ce qui est vraiment parti, chaque article de la commande une fois. */
    readonly departing: readonly { readonly sku: string; readonly quantity: number }[],
    readonly reasonCode: DeliveredCorrectionReasonCode,
    /** Le texte saisi, vide s'il n'y en a pas ; obligatoire pour « Autre ». */
    readonly reasonText: string,
    /** Ce que l'aperçu a montré. */
    readonly seen: DeliveredCorrectionSeenView,
  ) {}
}
