import type { AdjustmentDraft, AdjustmentDraftGesture } from "../entities/adjustment-draft.js";

/**
 * **Les brouillons de rattrapage, en écriture** — l'agrégat entre et sort
 * entier. Chaque lecture verrouille la ligne jusqu'à la fin de l'unité de
 * travail (à appeler dans une) ; chaque écriture est conditionnée sur l'état
 * et la révision lus : un enregistrement concurrent passé entre les deux fait
 * refuser celui-ci, jamais l'écraser.
 */
export abstract class AdjustmentDraftRepository {
  /** Le brouillon OUVERT de la commande pour ce geste, verrouillé ; `null` s'il n'y en a pas. */
  abstract lockOpen(
    orderId: string,
    gesture: AdjustmentDraftGesture,
  ): Promise<AdjustmentDraft | null>;

  /** Le brouillon, verrouillé ; `null` s'il n'existe pas. */
  abstract lockAndLoad(draftId: string): Promise<AdjustmentDraft | null>;

  /** Le brouillon `proposed` né de cette proposition, verrouillé ; `null` s'il n'y en a pas. */
  abstract lockProposedFor(proposalId: string): Promise<AdjustmentDraft | null>;

  /** Un brouillon est-il ouvert sur la commande pour ce geste ? Lu dans l'unité de l'appelant. */
  abstract hasOpen(orderId: string, gesture: AdjustmentDraftGesture): Promise<boolean>;

  /**
   * Range le brouillon neuf, ou sa transition, conditionnée sur l'état lu.
   *
   * @throws {DraftChangedConcurrentlyError} l'état a changé depuis la lecture, ou un
   *   autre brouillon a été ouvert sur la commande entre-temps.
   */
  abstract save(draft: AdjustmentDraft): Promise<void>;
}
