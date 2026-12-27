import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventQuotes, type EventQuote } from "../../../channels/commerce/index.js";
import { EventNotFoundError } from "../../domain/errors/event-errors.js";
import {
  EventQuoteNotFoundError,
  EventQuoteTakenError,
} from "../../domain/errors/event-purpose-errors.js";
import { EventReader } from "../../domain/ports/event.reader.js";
import { EventRepository } from "../../domain/ports/event.repository.js";
import { SetEventQuoteCommand } from "./set-event-quote.command.js";

/**
 * **Rattacher ou détacher le devis d'un événement.** Le devis lui-même ne
 * change pas : il se modifie, s'envoie et se facture en comptabilité. La base
 * tient l'unicité ; ce geste nomme l'autre événement avant d'y arriver.
 *
 * @sans-journal le bloc des événements n'a pas de journal : le devis a le sien,
 * et le lien se relit sur la ligne (`quote_id`).
 */
@CommandHandler(SetEventQuoteCommand)
export class SetEventQuoteHandler implements ICommandHandler<SetEventQuoteCommand, void> {
  constructor(
    private readonly events: EventRepository,
    private readonly reader: EventReader,
    private readonly quotes: EventQuotes,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetEventQuoteCommand): Promise<void> {
    const quote = command.quoteId === null ? null : await this.found(command.quoteId);
    const at = this.clock.now();
    await this.uow.run(async () => {
      const event = await this.events.load(command.eventId);
      if (event === null) {
        throw new EventNotFoundError(command.eventId);
      }
      if (quote === null) {
        event.unlinkQuote(at);
      } else if (event.purpose.quoteId !== quote.id) {
        const holder = await this.reader.nameOfEventQuoted(quote.id);
        if (holder !== null) {
          throw new EventQuoteTakenError(quote.number, holder);
        }
        event.linkQuote(quote, at);
      }
      await this.events.save(event);
    });
  }

  private async found(quoteId: string): Promise<EventQuote> {
    const quote = await this.quotes.find(quoteId);
    if (quote === null) {
      throw new EventQuoteNotFoundError(quoteId);
    }
    return quote;
  }
}
