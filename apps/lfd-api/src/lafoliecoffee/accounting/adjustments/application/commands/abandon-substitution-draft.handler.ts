import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { AdjustmentDraftRepository } from "../../domain/ports/adjustment-draft.repository.js";
import { SUBSTITUTION_DRAFT_GESTURE } from "../services/substitution-draft-document.js";
import { AbandonSubstitutionDraftCommand } from "./abandon-substitution-draft.command.js";

/**
 * **Abandonner le brouillon** : une transaction — le brouillon ouvert de la
 * commande verrouillé, passé `abandoned` par l'agrégat. Aucun brouillon
 * ouvert : rien à faire, et rien n'est refusé — abandonner deux fois ne fait
 * rien de plus.
 */
@CommandHandler(AbandonSubstitutionDraftCommand)
export class AbandonSubstitutionDraftHandler implements ICommandHandler<
  AbandonSubstitutionDraftCommand,
  void
> {
  constructor(
    private readonly drafts: AdjustmentDraftRepository,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: AbandonSubstitutionDraftCommand): Promise<void> {
    return this.uow.run(async () => {
      const draft = await this.drafts.lockOpen(command.orderId, SUBSTITUTION_DRAFT_GESTURE);
      if (draft === null) {
        return;
      }
      draft.abandon(command.staffUserId, this.clock.now());
      await this.drafts.save(draft);
    });
  }
}
