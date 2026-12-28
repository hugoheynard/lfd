import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventSupplierListRepository } from "../../domain/ports/event-supplier-list.repository.js";
import { ArchiveEventSupplierCommand } from "./archive-event-supplier.command.js";

/**
 * **Archiver un fournisseur** des événements : il ne se choisit plus, et reste sur les lignes qui le citent.
 * Rejoué, le geste ne change rien.
 *
 * @sans-journal le bloc des événements n'a pas de journal : l'auteur du dernier
 * geste est gardé sur la ligne (`updated_by`).
 */
@CommandHandler(ArchiveEventSupplierCommand)
export class ArchiveEventSupplierHandler implements ICommandHandler<
  ArchiveEventSupplierCommand,
  void
> {
  constructor(
    private readonly lists: EventSupplierListRepository,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ArchiveEventSupplierCommand): Promise<void> {
    const gesture = { by: command.staffUserId, at: this.clock.now() };
    await this.uow.run(async () => {
      const list = await this.lists.load();
      list.archive(command.supplierId, gesture);
      await this.lists.save(list);
    });
  }
}
