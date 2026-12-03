import type { AdjustmentDraftGesture } from "../../domain/entities/adjustment-draft.js";

/**
 * **Abandonner le brouillon d'un geste** de la commande. `staffUserId` est
 * l'id de la FICHE, reçu de la porte.
 */
export class AbandonAdjustmentDraftCommand {
  constructor(
    readonly gesture: AdjustmentDraftGesture,
    readonly orderId: string,
    readonly staffUserId: string,
  ) {}
}
