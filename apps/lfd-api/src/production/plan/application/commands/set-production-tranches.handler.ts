import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { ProductionTrancheSettings } from "../../../day/index.js";
import { ProductionTrancheSettingsUpdatedEvent } from "../../../day/index.js";
import { ProductionTrancheSettingsReader } from "../../../day/index.js";
import { ProductionTrancheSettingsRepository } from "../../../day/index.js";
import { SetProductionTranchesCommand } from "./set-production-tranches.command.js";

/**
 * Pose les tranches de production (plan `fournil/le-previsionnel.md`,
 * T1). L'agrégat juge la saisie AVANT toute lecture : un refus n'ouvre pas de
 * transaction. L'état remplacé est relu dans la transaction ; l'écriture et
 * son fait partent ensemble — un journal en panne annule le réglage.
 *
 * Reposer l'état en vigueur n'écrit rien et ne journalise rien : l'auteur figé
 * reste celui qui l'a vraiment posé. Sans `waves`, les vagues en vigueur sont
 * reprises — l'agrégat ne juge alors qu'une fois l'état remplacé relu.
 */
@CommandHandler(SetProductionTranchesCommand)
export class SetProductionTranchesHandler implements ICommandHandler<
  SetProductionTranchesCommand,
  void
> {
  constructor(
    private readonly reader: ProductionTrancheSettingsReader,
    private readonly settings: ProductionTrancheSettingsRepository,
    private readonly authors: StaffAuthorDirectory,
    private readonly events: DomainEventPublisher,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetProductionTranchesCommand): Promise<void> {
    const { mode, fixedTranches, waves } = command;
    const judged =
      waves === undefined ? null : ProductionTrancheSettings.set(mode, fixedTranches, waves);
    await this.uow.run(async () => {
      const previous = (await this.reader.current()) ?? ProductionTrancheSettings.defaults();
      const next = judged ?? ProductionTrancheSettings.set(mode, fixedTranches, previous.waves);
      if (previous.equals(next)) {
        return;
      }
      const authors = await this.authors.identify([command.staffUserId]);
      await this.settings.save(next, this.clock.now(), {
        staffUserId: command.staffUserId,
        name: authors.nameOf(command.staffUserId),
      });
      await this.events.publishTraced(new ProductionTrancheSettingsUpdatedEvent(next, previous));
    });
  }
}
