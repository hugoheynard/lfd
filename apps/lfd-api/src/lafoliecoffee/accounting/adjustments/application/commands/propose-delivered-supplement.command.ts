import type {
  DeliveredSupplementReasonCode,
  DeliveredSupplementSeenView,
  SupplementLinesPayload,
} from "@lfd/contracts";

/**
 * **« Un article en plus »** — proposer le complément constaté après coup
 * d'une commande remise, qu'une autre personne validera
 * (`plan-pointage-avant-facture.md`, §§ 35 et 36). Rien n'est écrit sur la
 * commande ici.
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte — jamais du corps.
 */
export class ProposeDeliveredSupplementCommand {
  constructor(
    /** La commande d'origine. */
    readonly orderId: string,
    readonly staffUserId: string,
    /** La clé d'intention de l'écran (en-tête `Idempotency-Key`). */
    readonly intentKey: string,
    /** Ce qui est parti en plus, chaque article une fois. */
    readonly lines: SupplementLinesPayload,
    readonly reasonCode: DeliveredSupplementReasonCode,
    /** Le texte saisi, vide s'il n'y en a pas ; obligatoire pour « Autre ». */
    readonly reasonText: string,
    /** Ce que l'aperçu a montré. */
    readonly seen: DeliveredSupplementSeenView,
  ) {}
}
