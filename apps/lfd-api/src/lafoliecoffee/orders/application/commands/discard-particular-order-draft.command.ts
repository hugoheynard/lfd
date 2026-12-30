/** Jette le brouillon d'un particulier. */
export class DiscardParticularOrderDraftCommand {
  constructor(readonly buyerUserId: string) {}
}
