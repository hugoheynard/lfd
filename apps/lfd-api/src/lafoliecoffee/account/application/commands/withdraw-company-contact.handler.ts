import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { CompanyContactWithdrawnEvent } from "../../domain/events/company-contact-withdrawn.event.js";
import { companyNamed } from "../../domain/events/journal-names.js";
import { CompanyNotFoundError } from "../../domain/errors/account-errors.js";
import { NotedContactNotFoundError } from "../../domain/errors/noted-contact-errors.js";
import { CompanyRepository } from "../../domain/ports/company.repository.js";
import { NotedContactReader } from "../../domain/ports/noted-contact.reader.js";
import { WithdrawCompanyContactCommand } from "./withdraw-company-contact.command.js";

/**
 * Annule un contact noté : un fait de plus au journal, qui désigne l'ancien.
 * Le contact précédent, s'il y en a un, redevient le dernier.
 *
 * Déjà annulé : rien à faire, et rien ne s'écrit. Deux clics simultanés
 * écriraient deux annulations du même contact, ce que les lecteurs comptent
 * comme une seule.
 *
 * @throws {CompanyNotFoundError} la société n'existe pas.
 * @throws {NotedContactNotFoundError} ce contact n'est pas noté sur elle.
 */
@CommandHandler(WithdrawCompanyContactCommand)
export class WithdrawCompanyContactHandler implements ICommandHandler<
  WithdrawCompanyContactCommand,
  void
> {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly contacts: NotedContactReader,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ companyId, contactId }: WithdrawCompanyContactCommand): Promise<void> {
    const company = await this.companies.load(companyId);
    if (company === null) {
      throw new CompanyNotFoundError(companyId);
    }
    const contact = await this.contacts.find(companyId, contactId);
    if (contact === null) {
      throw new NotedContactNotFoundError(contactId);
    }
    if (contact.withdrawn) {
      return;
    }
    await this.uow.run(() =>
      this.events.publishTraced(
        new CompanyContactWithdrawnEvent(companyNamed(companyId, company), contact),
      ),
    );
  }
}
