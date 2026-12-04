import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { InvoicePaymentTermsChangedEvent } from "../../domain/events/legal-entity.events.js";
import { InvoiceIssuerSettingsRepository } from "../../domain/ports/invoice-issuer-settings.repository.js";
import { PrintableIdentity } from "../../../../legal-entities/channels/readings/printable-identity.js";
import { loadIssuerOrFail } from "../entity-settings-support.js";
import { identityOrFail } from "../legal-entity-support.js";
import { SetInvoicePaymentTermsCommand } from "./legal-entity-commands.js";

/**
 * Règle les mentions de paiement de la facture de l'entité.
 *
 * Un fait au journal à chaque changement réel, l'APRÈS au payload : ces
 * mentions s'imprimeront sur des factures, et « quel taux portait la facture
 * de mars, et qui l'avait saisi » doit se lire seul. Une saisie rejouée
 * n'écrit rien (plan `facture-emise.md`).
 */
@CommandHandler(SetInvoicePaymentTermsCommand)
export class SetInvoicePaymentTermsHandler implements ICommandHandler<
  SetInvoicePaymentTermsCommand,
  void
> {
  constructor(
    private readonly entities: PrintableIdentity,
    private readonly issuers: InvoiceIssuerSettingsRepository,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetInvoicePaymentTermsCommand): Promise<void> {
    const entity = await identityOrFail(this.entities, command.legalEntityId);
    const issuer = await loadIssuerOrFail(this.issuers, command.legalEntityId);
    if (!issuer.setInvoicePaymentTerms(command.payload)) {
      return;
    }
    const terms = issuer.paymentTerms;
    const at = this.clock.now();
    await this.uow.run(async () => {
      await this.issuers.save(issuer);
      await this.events.publishTraced(
        new InvoicePaymentTermsChangedEvent({ id: entity.id, name: entity.name }, at, {
          latePenaltyRateBasisPoints: terms.latePenaltyRateBasisPoints,
          recoveryIndemnityCents: terms.recoveryIndemnityCents,
          earlyPaymentDiscount: terms.earlyPaymentDiscount,
        }),
      );
    });
  }
}
