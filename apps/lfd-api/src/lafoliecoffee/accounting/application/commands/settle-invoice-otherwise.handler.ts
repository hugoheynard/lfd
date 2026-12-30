import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { InvoiceNotAwaitingCollectionError } from "../../domain/errors/invoice-collection-errors.js";
import { InvoiceSettledOtherwiseEvent } from "../../domain/events/collection.events.js";
import { InvoiceCollectionRepository } from "../../domain/ports/invoice-collection.repository.js";
import { SettleInvoiceOtherwiseCommand } from "./settle-invoice-otherwise.command.js";

/**
 * **« Réglée autrement » d'une facture libre** : elle sort du prélèvement pour
 * de bon, avec une note qui dit comment. Le chargement la verrouille : un lot
 * qui la prendrait au même instant passe avant, et le geste est refusé.
 *
 * Une facture de bons se règle bon par bon (`SettleOrderOtherwiseHandler`).
 *
 * @throws {InvoiceNotAwaitingCollectionError} facture inconnue, ou qui n'est pas au prélèvement.
 * @throws {InvoiceCollectionTransitionError} déjà dans un lot, prélevée ou réglée.
 * @throws {InvoiceSettlementNoteRequiredError} note vide.
 */
@CommandHandler(SettleInvoiceOtherwiseCommand)
export class SettleInvoiceOtherwiseHandler implements ICommandHandler<
  SettleInvoiceOtherwiseCommand,
  void
> {
  constructor(
    private readonly invoices: InvoiceCollectionRepository,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SettleInvoiceOtherwiseCommand): Promise<void> {
    const at = this.clock.now();
    await this.uow.run(async () => {
      const [invoice] = await this.invoices.lockAll([command.invoiceId]);
      if (invoice === undefined) {
        throw new InvoiceNotAwaitingCollectionError(command.invoiceId);
      }
      const wasExcluded = invoice.stateName === "excluded";
      invoice.settleOtherwise(command.note, { at, staffId: command.staffUserId });
      await this.invoices.saveAll([invoice]);
      const { invoiceNumber, amountCents, settledNote } = invoice.toPersistence();
      await this.events.publishTraced(
        new InvoiceSettledOtherwiseEvent(
          { id: command.invoiceId, number: invoiceNumber },
          at,
          amountCents,
          wasExcluded ? "excluded" : "due",
          settledNote ?? "",
        ),
      );
    });
  }
}
