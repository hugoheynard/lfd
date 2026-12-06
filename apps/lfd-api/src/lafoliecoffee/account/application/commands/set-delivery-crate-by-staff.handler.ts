import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { DeliveryCrateSetEvent } from "../../domain/events/delivery-crate.event.js";
import { deliveryAddressOf } from "../../domain/events/journal-names.js";
import { CompanyAddressRepository } from "../../domain/ports/company-address.repository.js";
import { AccountJournalNames } from "../services/account-journal-names.service.js";
import { SetDeliveryCrateByStaffCommand } from "./set-delivery-crate-by-staff.command.js";

/**
 * Règle la récupération de contenant d'une adresse, par le carnet.
 *
 * Le carnet est chargé POUR cette société : une adresse d'une autre est
 * introuvable (404). Une valeur inchangée n'écrit rien et ne journalise rien.
 *
 * @throws {CompanyAddressNotFoundError}
 * @throws {InvalidCratePickupTimeError}
 */
@CommandHandler(SetDeliveryCrateByStaffCommand)
export class SetDeliveryCrateByStaffHandler implements ICommandHandler<
  SetDeliveryCrateByStaffCommand,
  void
> {
  constructor(
    private readonly addresses: CompanyAddressRepository,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly names: AccountJournalNames,
  ) {}

  async execute(command: SetDeliveryCrateByStaffCommand): Promise<void> {
    const book = await this.addresses.loadDeliveryBook(command.companyId);
    if (!book.setCrateDelivery(command.addressId, command.crate)) {
      return;
    }
    const company = await this.names.company(command.companyId);
    const address = deliveryAddressOf(book, command.addressId);
    await this.uow.run(async () => {
      await this.addresses.saveDeliveryBook(book);
      await this.events.publishTraced(new DeliveryCrateSetEvent(company, address, command.crate));
    });
  }
}
