import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventCustomers } from "../../../channels/commerce/index.js";
import { EventSupplierListRepository } from "../../domain/ports/event-supplier-list.repository.js";
import { CreateEventSupplierCommand } from "./create-event-supplier.command.js";
import { designatedAccount } from "./event-supplier-account-request.js";

/**
 * **Ajouter un fournisseur des événements.** Le compte se lit au commerce avant
 * la transaction : elle ne tient que l'écriture.
 *
 * @sans-journal le bloc des événements n'a pas de journal : l'auteur est gardé
 * sur la ligne (`created_by`).
 */
@CommandHandler(CreateEventSupplierCommand)
export class CreateEventSupplierHandler implements ICommandHandler<
  CreateEventSupplierCommand,
  string
> {
  constructor(
    private readonly lists: EventSupplierListRepository,
    private readonly customers: EventCustomers,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: CreateEventSupplierCommand): Promise<string> {
    const { name, kind, account } = command;
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "events.supplier.create",
        subject: intentSubject("event-supplier", name, kind, account),
      },
      CREATED_ID_REPLAY,
      (seal) => this.create(command, seal),
    );
  }

  private async create(
    command: CreateEventSupplierCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const account = await designatedAccount(command.account, this.customers);
    const id = this.ids.next();
    const gesture = { by: command.staffUserId, at: this.clock.now() };
    await this.uow.run(async () => {
      const list = await this.lists.load();
      list.add(id, command.kind, { name: command.name, account }, gesture);
      await this.lists.save(list);
      await seal(id);
    });
    return id;
  }
}
