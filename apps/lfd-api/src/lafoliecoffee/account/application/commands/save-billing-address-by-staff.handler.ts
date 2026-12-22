import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { sameBillingAddress } from "../../domain/services/billing-address.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { CompanyStepReachedEvent } from "../../domain/events/company-step-reached.event.js";
import { BillingAddressSavedByStaffEvent } from "../../domain/events/staff-address-acts.event.js";
import { CompanyAddressRepository } from "../../domain/ports/company-address.repository.js";
import { SaveBillingAddressByStaffCommand } from "./save-billing-address-by-staff.command.js";
import { AccountJournalNames } from "../services/account-journal-names.service.js";

/**
 * Geste du staff sur les **adresses** d'un client : l'adresse de facturation.
 *
 * Il partage avec les autres gestes d'adresse staff un dépôt, un mur (le
 * rattachement à la société) et une famille de faits (`staff-address-acts`).
 */
@CommandHandler(SaveBillingAddressByStaffCommand)
export class SaveBillingAddressByStaffHandler implements ICommandHandler<
  SaveBillingAddressByStaffCommand,
  void
> {
  constructor(
    private readonly addresses: CompanyAddressRepository,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly names: AccountJournalNames,
    private readonly durable: DurablePublisher,
  ) {}

  async execute(command: SaveBillingAddressByStaffCommand): Promise<void> {
    // Rejouer le geste ne change rien : ni écriture, ni fait au journal, ni étape.
    const stored = await this.addresses.findBilling(command.companyId);
    if (sameBillingAddress(stored, command.payload)) {
      return;
    }
    const company = await this.names.company(command.companyId);
    await this.uow.run(async () => {
      await this.addresses.saveBilling(command.companyId, command.payload);
      await this.events.publishTraced(
        new BillingAddressSavedByStaffEvent(company, command.payload),
      );
      // Pièce « facturation » franchie (une fois par société et étape).
      await this.durable.publish(
        new CompanyStepReachedEvent(company.id, company.name, "billing").durableFact(),
      );
    });
  }
}
