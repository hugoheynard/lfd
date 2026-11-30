import { Injectable } from "@nestjs/common";

import { DraftNotOpenError } from "../../domain/errors/draft-errors.js";
import { AdjustmentDraftRepository } from "../../domain/ports/adjustment-draft.repository.js";

/** Le brouillon d'où vient une proposition, et la révision lue. */
export interface DraftReference {
  readonly id: string;
  readonly revision: number;
}

/** La proposition née du brouillon, et qui l'a faite. */
export interface ProposedFrom {
  readonly proposalId: string;
  readonly orderId: string;
  readonly staffId: string;
  readonly at: Date;
}

/**
 * **Le brouillon suit sa proposition** (`plan-prix-du-remplacement.md`,
 * § 6.9, point 7), dans la transaction de l'appelant — à appeler dans une.
 * Proposer le passe `proposed` ; refuser ou retirer la proposition le
 * rouvre, pour que la saisie ne soit pas perdue.
 */
@Injectable()
export class ProposalDrafts {
  constructor(private readonly drafts: AdjustmentDraftRepository) {}

  /**
   * Le brouillon passe `proposed`, sur la révision lue.
   *
   * @throws {DraftNotOpenError} introuvable, d'une autre commande, ou plus ouvert.
   * @throws {DraftChangedConcurrentlyError} la révision lue n'est plus la dernière.
   */
  async markProposed(reference: DraftReference, from: ProposedFrom): Promise<void> {
    const draft = await this.drafts.lockAndLoad(reference.id);
    if (draft === null || draft.orderId !== from.orderId) {
      throw new DraftNotOpenError();
    }
    draft.propose(from.proposalId, reference.revision, from.staffId, from.at);
    await this.drafts.save(draft);
  }

  /**
   * La proposition est refusée ou retirée : son brouillon redevient ouvert.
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
