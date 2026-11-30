import type { SubstitutionDraftPayload } from "@lfd/contracts";

/**
 * **Enregistrer le brouillon d'« Un article remplacé »**
 * (`plan-prix-du-remplacement.md`, § 6.4) : remplace la saisie du brouillon
 * ouvert de la commande, ou l'ouvre. `staffUserId` est l'id de la FICHE,
 * reçu de la porte — jamais du corps.
 */
export class SaveSubstitutionDraftCommand {
  constructor(
    readonly orderId: string,
    readonly staffUserId: string,
    /** La révision lue ; `0` : aucun brouillon lu. */
    readonly revision: number,
    readonly payload: SubstitutionDraftPayload,
  ) {}
}
