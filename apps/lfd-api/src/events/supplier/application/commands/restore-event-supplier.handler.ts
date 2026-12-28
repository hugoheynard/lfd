import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventSupplierListRepository } from "../../domain/ports/event-supplier-list.repository.js";
import { RestoreEventSupplierCommand } from "./restore-event-supplier.command.js";

/**
 * **Rétablir un fournisseur archivé** des événements : il se choisit de nouveau sur une ligne.
 * Rejoué, le geste ne change rien.
 *
 * @sans-journal le bloc des événements n'a pas de journal : l'auteur du dernier
 * geste est gardé sur la ligne (`updated_by`).
 */
@CommandHandler(RestoreEventSupplierCommand)
export class RestoreEventSupplierHandler implements ICommandHandler<
  RestoreEventSupplierCommand,
  void
> {
  constructor(
    private readonly lists: EventSupplierListRepository,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: RestoreEventSupplierCommand): Promise<void> {
    const gesture = { by: command.staffUserId, at: this.clock.now() };
    await this.uow.run(async () => {
      const list = await this.lists.load();
      list.restore(command.supplierId, gesture);
      await this.lists.save(list);
    });
  }
}
