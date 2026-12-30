import type { ParticularOrderDraftPayload } from "@lfd/backoffice-contracts";

/** Met de côté la saisie d'un particulier. L'auteur vient de la porte, jamais du corps. */
export class SaveParticularOrderDraftCommand {
  constructor(
    readonly buyerUserId: string,
    readonly savedByStaffId: string,
    readonly payload: ParticularOrderDraftPayload,
  ) {}
}
