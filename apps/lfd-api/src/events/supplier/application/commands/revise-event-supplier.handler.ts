import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventCustomers } from "../../../channels/commerce/index.js";
import { EventSupplierListRepository } from "../../domain/ports/event-supplier-list.repository.js";
import { designatedAccount } from "./event-supplier-account-request.js";
import { ReviseEventSupplierCommand } from "./revise-event-supplier.command.js";

/**
 * **Modifier un fournisseur des événements.** Le compte est rejugé et ses noms
 * refigés à chaque enregistrement ; il se lit au commerce avant la transaction.
 *
 * @sans-journal le bloc des événements n'a pas de journal : l'auteur du dernier
 * geste est gardé sur la ligne (`updated_by`).
 */
@CommandHandler(ReviseEventSupplierCommand)
export class ReviseEventSupplierHandler implements ICommandHandler<
  ReviseEventSupplierCommand,
  void
> {
  constructor(
    private readonly lists: EventSupplierListRepository,
    private readonly customers: EventCustomers,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ReviseEventSupplierCommand): Promise<void> {
    const account = await designatedAccount(command.account, this.customers);
    const gesture = { by: command.staffUserId, at: this.clock.now() };
    await this.uow.run(async () => {
      const list = await this.lists.load();
      list.revise(command.supplierId, { name: command.name, account }, gesture);
      await this.lists.save(list);
    });
  }
}
