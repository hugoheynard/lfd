import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { PrintableIdentity } from "../../../../legal-entities/channels/readings/printable-identity.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { CollectionProcedureChangedEvent } from "../../domain/events/legal-entity.events.js";
import { CollectionBatchReader } from "../../domain/ports/collection-batch.reader.js";
import { EntityCollectionSettingsRepository } from "../../domain/ports/entity-collection-settings.repository.js";
import { loadCollectionSettingsOrFail } from "../entity-settings-support.js";
import { identityOrFail } from "../legal-entity-support.js";
import { SetCollectionProcedureCommand } from "./legal-entity-commands.js";

/**
 * Choisit la procédure de prélèvement de la société. Rien d'autre ne bouge :
 * mêmes lots, mêmes factures, mêmes retours. L'agrégat refuse tant qu'un
 * fichier téléchargé attend qu'on dise s'il est parti.
 */
@CommandHandler(SetCollectionProcedureCommand)
export class SetCollectionProcedureHandler implements ICommandHandler<
  SetCollectionProcedureCommand,
  void
> {
  constructor(
    private readonly entities: PrintableIdentity,
    private readonly collectionSettings: EntityCollectionSettingsRepository,
    private readonly batches: CollectionBatchReader,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetCollectionProcedureCommand): Promise<void> {
    const entity = await identityOrFail(this.entities, command.legalEntityId);
    const settings = await loadCollectionSettingsOrFail(
      this.collectionSettings,
      command.legalEntityId,
    );
    const waiting = (await this.batches.list(command.legalEntityId))
      .filter((batch) => batch.status === "constituted" && batch.lastDownloadedAt !== null)
      .map((batch) => `${batch.scheme} ${batch.periodLabel}`);
    if (!settings.chooseProcedure(command.mode, waiting)) {
      return;
    }
    const at = this.clock.now();
    await this.uow.run(async () => {
      await this.collectionSettings.save(settings);
      await this.events.publishTraced(
        new CollectionProcedureChangedEvent(
          { id: entity.id, name: entity.name },
          at,
          command.mode === "simplified",
        ),
      );
    });
  }
}
