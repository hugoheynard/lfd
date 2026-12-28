import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventCustomers } from "../../../channels/commerce/index.js";
import { PurchaseOrderRecipients } from "../../../purchase-order/domain/ports/purchase-order-recipients.js";
import { EventNotFoundError } from "../../domain/errors/event-errors.js";
import { EventCustomerNotFoundError } from "../../domain/errors/event-order-terms-errors.js";
import { EventRepository } from "../../domain/ports/event.repository.js";
import { EventOrderTerms } from "../../domain/value-objects/event-order-terms.js";
import { SetEventOrderTermsCommand } from "./set-event-order-terms.command.js";

/**
 * **Poser le client et le règlement** d'un événement. Le
 * commerce est lu avant la transaction : elle ne tient que l'écriture. Un client
 * sans compte remplacé s'efface aussi des bons et des commandes retirées.
 *
 * @sans-journal le bloc des événements n'a pas de journal : l'auteur du
 * dernier geste est gardé sur la ligne (`updated_by`).
 */
@CommandHandler(SetEventOrderTermsCommand)
export class SetEventOrderTermsHandler implements ICommandHandler<SetEventOrderTermsCommand, void> {
  constructor(
    private readonly events: EventRepository,
    private readonly customers: EventCustomers,
    private readonly recipients: PurchaseOrderRecipients,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetEventOrderTermsCommand): Promise<void> {
    const terms = await this.agreedTerms(command);
    const at = this.clock.now();
    await this.uow.run(async () => {
      const event = await this.events.load(command.eventId);
      if (event === null) {
        throw new EventNotFoundError(command.eventId);
      }
      event.setOrderTerms(terms, command.staffUserId, at);
      await this.events.save(event);
      if (event.hasDroppedContact) {
        await this.recipients.eraseForEvent(event.id, at);
      }
    });
  }

  private async agreedTerms(command: SetEventOrderTermsCommand): Promise<EventOrderTerms> {
    const customer = await this.customers.find(command.companyId);
    if (customer === null) {
      throw new EventCustomerNotFoundError(command.companyId);
    }
    return EventOrderTerms.agree({
      companyId: command.companyId,
      customer,
      buyerUserId: command.buyerUserId,
      settlement: command.settlement,
      deposit: command.deposit,
    });
  }
}
