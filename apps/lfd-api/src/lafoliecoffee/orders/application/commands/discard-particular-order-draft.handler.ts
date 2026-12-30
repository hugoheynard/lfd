import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { ParticularOrderDraftRepository } from "../../domain/ports/particular-order-draft.repository.js";
import { DiscardParticularOrderDraftCommand } from "./discard-particular-order-draft.command.js";

/** Jette le brouillon. **Idempotent** : l'appelant veut qu'il n'y en ait plus. */
@CommandHandler(DiscardParticularOrderDraftCommand)
export class DiscardParticularOrderDraftHandler implements ICommandHandler<
  DiscardParticularOrderDraftCommand,
  void
> {
  constructor(private readonly drafts: ParticularOrderDraftRepository) {}

  execute(command: DiscardParticularOrderDraftCommand): Promise<void> {
    return this.drafts.discard(command.buyerUserId);
  }
}
