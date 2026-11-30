import type { AdjustmentDraftGesture, AdjustmentDraftState } from "../entities/adjustment-draft.js";

/**
 * **Les brouillons ouverts**, en lecture simple, sans verrou. Ce n'est que la
 * moitié de « vivant » : la lecture nommée `LiveDrafts` y ajoute la commande
 * non engagée, et c'est elle que l'écran lit.
 */
export abstract class OpenDraftsReader {
  /** Les brouillons ouverts de ces commandes pour ce geste, un au plus par commande. */
  abstract openAmong(
    orderIds: readonly string[],
    gesture: AdjustmentDraftGesture,
  ): Promise<readonly AdjustmentDraftState[]>;
}
