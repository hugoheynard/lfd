import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { CompanyNotFoundError } from "../../domain/errors/account-errors.js";
import { PaymentTermsGrantedEvent } from "../../domain/events/staff-acts.event.js";
import { companyNamed } from "../../domain/events/journal-names.js";
import { AccountPaymentOpening } from "../../domain/ports/account-payment-opening.js";
import { CompanyRepository } from "../../domain/ports/company.repository.js";
import { GrantTermsCommand } from "./grant-terms.command.js";

/**
 * Fixe la condition de règlement convenue avec le client.
 *
 * Handler **staff** (Porte B) des pièces d'activation. Il ne rejoue **aucun mur
 * membership** — l'auth staff (`AdminAuthGuard`) garde la route en amont, et le
 * staff n'est membre d'aucune société. Il délègue directement au même port
 * d'écriture que son homologue client : la logique de persistance n'est écrite
 * qu'une fois, seul le mur diffère.
 *
 * **Accorder, c'est dire comment le client règle** (décidé par Hugo le
 * 2026-12-22) : l'accord et son moyen s'écrivent ensemble, ou pas du tout.
 */
@CommandHandler(GrantTermsCommand)
export class GrantTermsHandler implements ICommandHandler<GrantTermsCommand, void> {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly payments: AccountPaymentOpening,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(command: GrantTermsCommand): Promise<void> {
    const company = await this.companies.load(command.companyId);
    if (company === null) {
      throw new CompanyNotFoundError(command.companyId);
    }
    const alreadyOnAccount = company.grantedTerms.length > 0;
    const changed = company.grantTerms(command.grantedTerms);
    const onAccount = company.grantedTerms.length > 0;
    // Un moyen redit sur un accord inchangé repasse par le port : un rejeu n'y
    // écrit rien, un moyen différent y est jugé — jamais ignoré en silence.
    const opens = onAccount && (!alreadyOnAccount || command.collectionMeans !== null);
    if (!changed && !opens) {
      return;
    }
    if (changed) {
      // Après la méthode métier : un rejeu à l'identique n'a rien changé, il ne
      // devient pas un refus.
      company.ensureReadAt(command.expectedRevision);
    }
    await this.uow.run(async () => {
      if (changed) {
        await this.companies.save(company);
        await this.events.publishTraced(
          new PaymentTermsGrantedEvent(
            companyNamed(command.companyId, company),
            command.grantedTerms,
          ),
        );
      }
      if (opens) {
        await this.payments.open(
          { id: command.companyId, name: company.displayName() },
          command.collectionMeans,
          this.clock.now(),
          command.staffUserId,
        );
      }
    });
  }
}
