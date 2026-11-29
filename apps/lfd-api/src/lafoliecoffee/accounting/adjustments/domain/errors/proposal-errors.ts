import {
  AuthorizationError,
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * **Les refus de la validation à deux** (`plan-pointage-avant-facture.md`,
 * §§ 26, 29 et 30). Chaque phrase dit le cas et le geste de sortie : elle est
 * lue dans « À valider » et « Mes propositions ».
 */

/** Les mots d'un sort, dans une phrase de refus. */
const CLOSED_WORDS = {
  approved: "déjà validée",
  rejected: "refusée",
  withdrawn: "retirée par son auteur",
  failed: "close sur un échec",
} as const;

export type ClosedProposalStatus = keyof typeof CLOSED_WORDS;

export class ProposalNotFoundError extends ResourceNotFoundError {
  constructor(proposalId: string) {
    super(
      "accounting.proposal.not_found",
      `La proposition ${proposalId} est introuvable : rechargez la liste des propositions.`,
    );
  }
}

/** L'index partiel : une seule proposition vivante par commande. */
export class ProposalAlreadyPendingError extends BusinessError {
  constructor(orderReference: string) {
    super(
      "accounting.proposal.already_pending",
      `Une proposition attend déjà sur cette commande (${orderReference}) : faites-la valider, ` +
        "refuser ou retirer avant d'en proposer une autre.",
    );
  }
}

/** L'écriture conditionnée n'a rien écrit : un autre geste est passé entre la lecture et l'écriture. */
export class ProposalDecidedConcurrentlyError extends BusinessError {
  constructor() {
    super(
      "accounting.proposal.decided_concurrently",
      "Cette proposition vient d'être décidée par quelqu'un d'autre : rechargez la liste pour voir son sort.",
    );
  }
}

/** Une transition depuis un état clos. */
export class ProposalClosedError extends BusinessError {
  constructor(status: ClosedProposalStatus) {
    super(
      "accounting.proposal.closed",
      `Cette proposition est ${CLOSED_WORDS[status]} : rien n'a changé. Proposez de nouveau si un geste reste à faire.`,
    );
  }
}

/** Refuser ou retirer une proposition dont la validation est en cours. */
export class ProposalExecutingError extends BusinessError {
  constructor() {
    super(
      "accounting.proposal.executing",
      "Une validation est en cours sur cette proposition : rechargez dans un instant pour voir son sort.",
    );
  }
}

/** L'auteur qui valide sa propre proposition sans en tenir le droit. */
export class ProposalSelfApprovalRefusedError extends AuthorizationError {
  constructor() {
    super(
      "accounting.proposal.self_approval_refused",
      "Vous êtes l'auteur de cette proposition : une autre personne doit la valider. Une équipe " +
        "d'une seule personne reçoit le droit « Valider ses propres rattrapages » à l'écran des rôles.",
    );
  }
}

/** Le refus d'une proposition est le geste d'un autre que son auteur. */
export class ProposalRejectedByAuthorError extends AuthorizationError {
  constructor() {
    super(
      "accounting.proposal.rejected_by_author",
      "Vous êtes l'auteur de cette proposition : retirez-la plutôt que de la refuser.",
    );
  }
}

/** Seul l'auteur retire. */
export class ProposalWithdrawalRefusedError extends AuthorizationError {
  constructor() {
    super(
      "accounting.proposal.withdrawal_refused",
      "Seul l'auteur d'une proposition peut la retirer : si vous tenez la validation, refusez-la avec une note.",
    );
  }
}

/** Un refus sans note, ou une note trop longue. */
export class ProposalNoteInvalidError extends DomainError {
  constructor(reason: string) {
    super("accounting.proposal.note_invalid", reason);
  }
}

/** Le `seen` envoyé n'est pas celui que l'aperçu rend maintenant. */
export class ProposalSeenChangedError extends BusinessError {
  constructor() {
    super(
      "accounting.proposal.seen_changed",
      "La commande a changé depuis l'aperçu (total, règlement ou encaissement) : rien n'a été " +
        "proposé. Rouvrez l'aperçu, puis proposez de nouveau.",
    );
  }
}

/** L'aperçu du propriétaire refuse le geste : rien n'est proposé, et le refus est dit tel quel. */
export class ProposalPreviewRefusedError extends BusinessError {
  constructor(
    readonly ownerCode: string,
    ownerMessage: string,
  ) {
    super("accounting.proposal.preview_refused", ownerMessage);
  }
}
