import type {
  DeliveredReviewInputPayload,
  DeliveredReviewReasonCode,
  DeliveredReviewSeenView,
} from "@lfd/contracts";

import type { DraftReference } from "../services/proposal-drafts.js";

/**
 * **« Revoir le bon remis »** — proposer, en un seul geste, le livré corrigé,
 * des remplacements et des articles en plus (`plan-revoir-le-bon-remis.md`,
 * §§ 2.6 à 2.10). Validation à quatre yeux éteinte, la proposition
 * s'applique aussitôt par son auteur.
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte — jamais du corps.
 */
export class ProposeDeliveredReviewCommand {
  constructor(
    readonly orderId: string,
    readonly staffUserId: string,
    /** La clé d'intention de l'écran (en-tête `Idempotency-Key`). */
    readonly intentKey: string,
    /** Les écarts au bon remis, leurs motifs propres et le prix des remplaçants. */
    readonly review: DeliveredReviewInputPayload,
    /** Le motif commun, repris par toute ligne qui n'a pas le sien. */
    readonly reasonCode: DeliveredReviewReasonCode,
    /** Le texte saisi, vide s'il n'y en a pas ; obligatoire pour « Autre ». */
    readonly reasonText: string,
    /** Ce que l'aperçu a montré. */
    readonly seen: DeliveredReviewSeenView,
    /** Le brouillon d'où vient la saisie, et la révision lue ; `null` : sans brouillon. */
    readonly draft: DraftReference | null = null,
    /** Les brouillons des anciens gestes repris par la revue : clos avec la proposition. */
    readonly takenOverDrafts: readonly DraftReference[] = [],
    /**
     * L'auteur tient-il `b2b_accounting_adjustments_gesture:write` ? Lu par la
     * porte dans l'accès résolu ; une revue qui change les gestes du bon l'exige.
     */
    readonly mayGesture: boolean = false,
  ) {}
}
