import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventNotFoundError } from "../../domain/errors/event-errors.js";
import { EventRepository } from "../../domain/ports/event.repository.js";
import { EventContact } from "../../domain/value-objects/event-contact.js";
import { SetEventContactCommand } from "./set-event-contact.command.js";

/**
 * **Noter un client sans compte** sur un événement : le client enregistré et son
 * règlement s'effacent dans la même transaction, les commandes restent.
 *
 * @sans-journal une donnée personnelle qui doit pouvoir s'effacer : un journal en
 * garderait une copie. L'auteur du dernier geste est sur la ligne (`updated_by`).
 */
@CommandHandler(SetEventContactCommand)
export class SetEventContactHandler implements ICommandHandler<SetEventContactCommand, void> {
  constructor(
    private readonly events: EventRepository,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetEventContactCommand): Promise<void> {
    const contact = EventContact.of(command.contact);
    const at = this.clock.now();
    await this.uow.run(async () => {
      const event = await this.events.load(command.eventId);
      if (event === null) {
        throw new EventNotFoundError(command.eventId);
      }
      event.setContact(contact, command.staffUserId, at);
      await this.events.save(event);
    });
  }
}
