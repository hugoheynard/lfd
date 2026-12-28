import { DomainError } from "../../../../../platform/shared/errors/app-error.js";

/** Quels billets d'un événement se cèdent à quelqu'un d'autre. */
export interface TransferRules {
  /** Les billets payés et gratuits. */
  readonly transferAllowed: boolean;
  /** Les invitations aussi : l'équipe les a offertes à une personne. */
  readonly transferInvitations: boolean;
}

/** Un billet pris se donne ; une invitation reste à la personne invitée. */
export const DEFAULT_TRANSFER_RULES: TransferRules = {
  transferAllowed: true,
  transferInvitations: false,
};

/** Les invitations se céderaient alors qu'aucun autre billet ne se cède. */
export class InvitationsAloneTransferableError extends DomainError {
  constructor() {
    super(
      "folie_event.event.invitations_alone_transferable",
      "Les invitations ne peuvent pas être données à quelqu'un d'autre quand les billets payés et gratuits ne le peuvent pas : permettez d'abord de donner les billets payés et gratuits, ou décochez les invitations.",
    );
  }
}

/**
 * **Ce qui se cède** (`plan-e6.md`, § 5). Permettre les invitations n'a de sens
 * qu'en plus des autres billets : la combinaison contraire se refuse, plutôt
 * que d'enregistrer un réglage sans effet.
 *
 * @throws {InvitationsAloneTransferableError} les invitations sans les autres billets.
 */
export function checkedTransferRules(rules: TransferRules): TransferRules {
  if (rules.transferInvitations && !rules.transferAllowed) {
    throw new InvitationsAloneTransferableError();
  }
  return rules;
}
