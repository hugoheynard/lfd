import { Injectable } from "@nestjs/common";

import type { AdjustmentDraftGesture } from "../../domain/entities/adjustment-draft.js";
import { DraftNotOpenError } from "../../domain/errors/draft-errors.js";
import { AdjustmentDraftRepository } from "../../domain/ports/adjustment-draft.repository.js";

/** Le brouillon d'où vient une proposition, et la révision lue. */
export interface DraftReference {
  readonly id: string;
  readonly revision: number;
}

/** La proposition née du brouillon, son geste, et qui l'a faite. */
export interface ProposedFrom {
  readonly proposalId: string;
  readonly gesture: AdjustmentDraftGesture;
  readonly orderId: string;
  readonly staffId: string;
  readonly at: Date;
}

/**
 * **Le brouillon suit sa proposition** (`le-pointage-et-les-rattrapages.md`),
 * dans la transaction de l'appelant — à appeler dans une. Proposer le passe
 * `proposed` ; refuser ou retirer la proposition, ou un refus du geste à la
 * validation, le rouvre, pour que la saisie ne soit pas perdue.
 */
@Injectable()
export class ProposalDrafts {
  constructor(private readonly drafts: AdjustmentDraftRepository) {}

  /**
   * Le brouillon passe `proposed`, sur la révision lue, s'il est du geste de
   * la proposition.
   *
   * @throws {DraftOfAnotherGestureError} le brouillon est celui d'un autre geste.
   * @throws {DraftNotOpenError} introuvable, d'une autre commande, ou plus ouvert.
   * @throws {DraftChangedConcurrentlyError} la révision lue n'est plus la dernière.
   */
  async markProposed(reference: DraftReference, from: ProposedFrom): Promise<void> {
    const draft = await this.drafts.lockAndLoad(reference.id);
    if (draft === null || draft.orderId !== from.orderId) {
      throw new DraftNotOpenError();
    }
    draft.propose(from.proposalId, from.gesture, reference.revision, from.staffId, from.at);
    await this.drafts.save(draft);
  }

  /**
   * Les brouillons des anciens gestes repris par « Revoir le bon remis » se
   * closent avec sa proposition, chacun sur la révision lue. Un brouillon
   * d'une autre commande est refusé comme introuvable.
   *
   * @throws {DraftNotOpenError} introuvable, d'une autre commande, ou plus ouvert.
   * @throws {DraftOfAnotherGestureError} un brouillon que la revue ne reprend pas.
   * @throws {DraftChangedConcurrentlyError} un collègue l'a modifié depuis la reprise.
   */
  async closeTakenOver(
    references: readonly DraftReference[],
    by: { readonly orderId: string; readonly staffId: string; readonly at: Date },
  ): Promise<void> {
    for (const reference of references) {
      const draft = await this.drafts.lockAndLoad(reference.id);
      if (draft === null || draft.orderId !== by.orderId) {
        throw new DraftNotOpenError();
      }
      draft.takeOver(reference.revision, by.staffId, by.at);
      await this.drafts.save(draft);
    }
  }

  /**
   * La proposition est refusée, retirée, ou son geste refusé à la validation :
   * son brouillon redevient ouvert.
   * Si un autre brouillon a été ouvert sur la commande pendant qu'elle
   * attendait — il ne bloque rien —, l'index « un ouvert par commande »
   * interdit d'en rouvrir un second : celui-ci passe `abandoned`, et c'est
   * l'autre saisie qui reste. Aucun brouillon : rien à faire.
   *
   * Lu puis écrit dans la même transaction ; un brouillon ouvert par un autre
   * poste entre les deux fait refuser l'écriture (l'index), et le refus ou le
   * retrait se refait.
   */
  async afterDecision(proposalId: string, staffId: string, at: Date): Promise<void> {
    const draft = await this.drafts.lockProposedFor(proposalId);
    if (draft === null) {
      return;
    }
    const { gesture } = draft.toSnapshot();
    if (await this.drafts.hasOpen(draft.orderId, gesture)) {
      draft.abandon(staffId, at);
    } else {
      draft.reopen();
    }
    await this.drafts.save(draft);
  }
}
