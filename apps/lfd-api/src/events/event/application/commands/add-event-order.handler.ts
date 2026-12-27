import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventPickupPoints } from "../../../channels/commerce/index.js";
import { EventNotFoundError } from "../../domain/errors/event-errors.js";
import { EventRepository } from "../../domain/ports/event.repository.js";
import { AddEventOrderCommand } from "./add-event-order.command.js";
import { orderDetailsFrom } from "./event-order-request.js";

/**
 * **Ajouter une commande à un événement** — rend son identifiant. Le point se
 * lit au commerce avant la transaction : elle ne tient que l'écriture.
 *
 * @sans-journal le bloc des événements n'a pas de journal : l'auteur du
 * dernier geste est gardé sur la ligne (`updated_by`).
 */
@CommandHandler(AddEventOrderCommand)
export class AddEventOrderHandler implements ICommandHandler<AddEventOrderCommand, string> {
  constructor(
    private readonly events: EventRepository,
    private readonly pickupPoints: EventPickupPoints,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: AddEventOrderCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "events.order.add",
        subject: intentSubject("event-order", command.eventId, JSON.stringify(command.order)),
      },
      CREATED_ID_REPLAY,
      (seal) => this.add(command, seal),
    );
  }

  private async add(
    command: AddEventOrderCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const details = await orderDetailsFrom(command.order, this.pickupPoints);
    const id = this.ids.next();
    const gesture = { by: command.staffUserId, at: this.clock.now() };
    await this.uow.run(async () => {
      const event = await this.events.load(command.eventId);
      if (event === null) {
        throw new EventNotFoundError(command.eventId);
      }
      event.addOrder(id, details, gesture);
      await this.events.save(event);
      await seal(id);
    });
    return id;
  }
}
