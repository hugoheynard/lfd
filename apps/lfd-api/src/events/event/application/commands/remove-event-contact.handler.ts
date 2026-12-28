import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventNotFoundError } from "../../domain/errors/event-errors.js";
import { EventRepository } from "../../domain/ports/event.repository.js";
import { RemoveEventContactCommand } from "./remove-event-contact.command.js";

/**
 * **Effacer le client sans compte** : sa ligne disparaît de la base, les
 * commandes de l'événement restent. Rejoué, le geste ne change rien.
 *
 * @sans-journal l'effacement d'une donnée personnelle n'en laisse pas de copie.
 */
@CommandHandler(RemoveEventContactCommand)
export class RemoveEventContactHandler implements ICommandHandler<RemoveEventContactCommand, void> {
  constructor(
    private readonly events: EventRepository,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: RemoveEventContactCommand): Promise<void> {
    const at = this.clock.now();
    await this.uow.run(async () => {
      const event = await this.events.load(command.eventId);
      if (event === null) {
        throw new EventNotFoundError(command.eventId);
      }
      event.removeContact(at);
      await this.events.save(event);
    });
  }
}
