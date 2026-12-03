import type { AdjustmentDraftGesture } from "../../domain/entities/adjustment-draft.js";
import type { AdjustmentDraftPayloads } from "../drafts/adjustment-draft-form.js";

/**
 * **Enregistrer le brouillon d'un geste à articles** : remplace la saisie du
 * brouillon ouvert de la commande pour ce geste, ou l'ouvre. La saisie est
 * celle du geste — le type la lie au geste, et le contrôleur du geste l'a
 * lue par son schéma souple. `staffUserId` est l'id de la FICHE, reçu de la
 * porte — jamais du corps.
 */
export class SaveAdjustmentDraftCommand<G extends AdjustmentDraftGesture = AdjustmentDraftGesture> {
  constructor(
    readonly gesture: G,
    readonly orderId: string,
    readonly staffUserId: string,
    /** La révision lue ; `0` : aucun brouillon lu. */
    readonly revision: number,
    readonly payload: AdjustmentDraftPayloads[G],
  ) {}
}
