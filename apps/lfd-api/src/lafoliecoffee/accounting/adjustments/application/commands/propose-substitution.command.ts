import type {
  SubstitutionArticlesPayload,
  SubstitutionPricing,
  SubstitutionReasonCode,
  SubstitutionSeenView,
} from "@lfd/contracts";

/**
 * **« Un article remplacé »** — proposer le remplacement constaté après coup
 * d'un article d'une commande remise, qu'une autre personne validera
 * (`le-pointage-et-les-rattrapages.md`, partie 7). Rien n'est écrit sur la
 * commande ici.
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte — jamais du corps.
 */
export class ProposeSubstitutionCommand {
  constructor(
    readonly orderId: string,
    readonly staffUserId: string,
    /** La clé d'intention de l'écran (en-tête `Idempotency-Key`). */
    readonly intentKey: string,
    /** Les lignes : chaque article remplacé, et son remplaçant. */
    readonly articles: SubstitutionArticlesPayload,
    /** Le prix choisi : au prix de l'article d'origine, ou du remplacement. */
    readonly pricing: SubstitutionPricing,
    readonly reasonCode: SubstitutionReasonCode,
    /** Le texte saisi, vide s'il n'y en a pas ; obligatoire pour « Autre ». */
    readonly reasonText: string,
    /** Ce que l'aperçu a montré. */
    readonly seen: SubstitutionSeenView,
  ) {}
}
