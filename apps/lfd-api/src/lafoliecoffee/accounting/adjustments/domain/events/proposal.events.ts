import type { JournaledEvent, JournalFact } from "../../../../../platform/journal/journal-fact.js";
import type { AdjustmentProposal } from "../entities/adjustment-proposal.js";
import type { LineReason } from "../value-objects/delivered-review-reason.js";
import type { SelfApprovalReason } from "../value-objects/self-approval-ground.js";

/**
 * **Les faits de la validation à deux** (`le-pointage-et-les-rattrapages.md`, « Au journal ») — un par transition. Sujet : la commande, nommée par
 * son numéro à la proposition. Le retour à l'attente après une panne n'en a
 * pas : rien n'a changé.
 */

function factOf(
  type: JournalFact["type"],
  proposal: AdjustmentProposal,
  payload: Readonly<
    Record<string, string | boolean | readonly LineReason[] | readonly KeptOriginal[]>
  >,
): JournalFact {
  return {
    type,
    subjectType: "order",
    subjectId: proposal.orderId,
    payload: { subjectLabel: proposal.orderReference, proposalId: proposal.id, ...payload },
  };
}

/**
 * Un remplacement dont l'article d'origine est laissé au client : « En
 * remplacement de N × X, laissé au client ». Le bon d'origine n'a pas changé.
 */
export interface KeptOriginal {
  readonly replacedSku: string;
  readonly replacedQuantity: number;
  readonly replacementSku: string;
  readonly replacementQuantity: number;
}

/** Un rattrapage d'argent proposé, qui attend sa validation. */
export class ProposalProposedEvent implements JournaledEvent {
  constructor(readonly proposal: AdjustmentProposal) {}

  journalFact(): JournalFact {
    return factOf("accounting_adjustment_proposal.proposed", this.proposal, {
      gesture: this.proposal.act.gesture,
      reasonCode: this.proposal.reasonCode,
      reason: this.proposal.reasonText,
    });
  }
}

/**
 * Validée : le geste a eu lieu, la trace est écrite. Validée par son auteur,
 * le fait dit sur quel motif — son droit propre, ou la validation à quatre
 * yeux éteinte.
 */
export class ProposalApprovedEvent implements JournaledEvent {
  constructor(
    readonly proposal: AdjustmentProposal,
    readonly selfApprovalGround: SelfApprovalReason | null,
    /** Les motifs propres des lignes ; vide : le champ est absent, le motif commun vaut. */
    readonly lineReasons: readonly LineReason[] = [],
    /** Les remplacements laissés au client ; vide : le champ est absent. */
    readonly keptOriginals: readonly KeptOriginal[] = [],
  ) {}

  journalFact(): JournalFact {
    return factOf("accounting_adjustment_proposal.approved", this.proposal, {
      gesture: this.proposal.act.gesture,
      selfApproved: this.selfApprovalGround !== null,
      ...(this.selfApprovalGround === null ? {} : { selfApprovalGround: this.selfApprovalGround }),
      ...(this.lineReasons.length === 0 ? {} : { lineReasons: this.lineReasons }),
      ...(this.keptOriginals.length === 0 ? {} : { keptOriginals: this.keptOriginals }),
    });
  }
}

/** Refusée, avec sa note. */
export class ProposalRejectedEvent implements JournaledEvent {
  constructor(
    readonly proposal: AdjustmentProposal,
    readonly note: string,
  ) {}

  journalFact(): JournalFact {
    return factOf("accounting_adjustment_proposal.rejected", this.proposal, { note: this.note });
  }
}

/** Retirée par son auteur. */
export class ProposalWithdrawnEvent implements JournaledEvent {
  constructor(readonly proposal: AdjustmentProposal) {}

  journalFact(): JournalFact {
    return factOf("accounting_adjustment_proposal.withdrawn", this.proposal, {});
  }
}

/** Le propriétaire a refusé le geste à la validation. */
export class ProposalFailedEvent implements JournaledEvent {
  constructor(
    readonly proposal: AdjustmentProposal,
    readonly message: string,
  ) {}

  journalFact(): JournalFact {
    return factOf("accounting_adjustment_proposal.failed", this.proposal, {
      message: this.message,
    });
  }
}
