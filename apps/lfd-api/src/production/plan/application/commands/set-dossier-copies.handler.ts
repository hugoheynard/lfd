import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { DossierCopySettings } from "../../domain/entities/dossier-copy-settings.js";
import { DossierCopySettingsUpdatedEvent } from "../../domain/events/dossier-copy-settings.events.js";
import { DossierCopySettingsReader } from "../../domain/ports/dossier-copy-settings.reader.js";
import { DEFAULT_DOSSIER_COPIES } from "../../domain/services/day-dossier-selection.js";
import { DossierCopySettingsRepository } from "../../domain/ports/dossier-copy-settings.repository.js";
import { SetDossierCopiesCommand } from "./set-dossier-copies.command.js";

/**
 * Pose les exemplaires du dossier. L'agrégat juge la saisie AVANT toute
 * lecture ; l'état remplacé est relu dans la transaction, et l'écriture part
 * avec son fait — un journal en panne annule le réglage. Reposer l'état en
 * vigueur n'écrit rien et ne journalise rien.
 */
@CommandHandler(SetDossierCopiesCommand)
export class SetDossierCopiesHandler implements ICommandHandler<SetDossierCopiesCommand, void> {
  constructor(
    private readonly reader: DossierCopySettingsReader,
    private readonly settings: DossierCopySettingsRepository,
    private readonly authors: StaffAuthorDirectory,
    private readonly events: DomainEventPublisher,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetDossierCopiesCommand): Promise<void> {
    const { copies } = command;
    // Jugée AVANT toute lecture, avec le défaut à la place d'un nombre absent.
    DossierCopySettings.of({
      ...copies,
      crates: copies.crates ?? DEFAULT_DOSSIER_COPIES.crates,
      pickupTable: copies.pickupTable ?? DEFAULT_DOSSIER_COPIES.pickupTable,
    });
    await this.uow.run(async () => {
      const previous = (await this.reader.current()) ?? DossierCopySettings.defaults();
      const next = DossierCopySettings.of({
        ...copies,
        crates: copies.crates ?? previous.copies.crates,
        pickupTable: copies.pickupTable ?? previous.copies.pickupTable,
      });
      if (previous.equals(next)) {
        return;
      }
      const authors = await this.authors.identify([command.staffUserId]);
      await this.settings.save(next, this.clock.now(), {
        staffUserId: command.staffUserId,
        name: authors.nameOf(command.staffUserId),
      });
      await this.events.publishTraced(new DossierCopySettingsUpdatedEvent(next, previous));
    });
  }
}
