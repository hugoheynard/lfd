import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { AdjustmentDraftRepository } from "../../domain/ports/adjustment-draft.repository.js";
import { AbandonAdjustmentDraftCommand } from "./abandon-adjustment-draft.command.js";

/**
 * **Abandonner le brouillon d'un geste** : une transaction — le brouillon
 * ouvert de la commande pour ce geste verrouillé, passé `abandoned` par
 * l'agrégat. Les brouillons des autres gestes ne bougent pas. Aucun
 * brouillon ouvert : rien à faire, et rien n'est refusé — abandonner deux
 * fois ne fait rien de plus.
 */
@CommandHandler(AbandonAdjustmentDraftCommand)
export class AbandonAdjustmentDraftHandler implements ICommandHandler<
  AbandonAdjustmentDraftCommand,
  void
> {
  constructor(
    private readonly drafts: AdjustmentDraftRepository,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: AbandonAdjustmentDraftCommand): Promise<void> {
    return this.uow.run(async () => {
      const draft = await this.drafts.lockOpen(command.orderId, command.gesture);
      if (draft === null) {
        return;
      }
      draft.abandon(command.staffUserId, this.clock.now());
      await this.drafts.save(draft);
    });
  }
}
