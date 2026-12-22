import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { PrintableIdentity } from "../../../../legal-entities/channels/readings/printable-identity.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { BillingPayerNotFoundError } from "../../domain/errors/billing-mode-errors.js";
import { PayerCardInvoicingCancelledEvent } from "../../domain/events/card-invoicing.events.js";
import { PayerCardInvoicingRepository } from "../../domain/ports/payer-card-invoicing.repository.js";
import { PayerChangeLock } from "../../domain/ports/payer-change-lock.js";
import { PayerStandingReader } from "../../domain/ports/payer-standing.reader.js";
import { identityOrFail } from "../legal-entity-support.js";
import { CancelPayerCardInvoicingCommand } from "./cancel-payer-card-invoicing.command.js";

/**
 * Annule le réglage de facture carte programmé d'un payeur. Pas de garde
 * « payeur » : un compte devenu site depuis le geste doit pouvoir défaire ce
 * qui avait été programmé pour lui. L'historique refuse quand rien n'est
 * programmé.
 */
@CommandHandler(CancelPayerCardInvoicingCommand)
export class CancelPayerCardInvoicingHandler implements ICommandHandler<
  CancelPayerCardInvoicingCommand,
  void
> {
  constructor(
    private readonly entities: PrintableIdentity,
    private readonly standings: PayerStandingReader,
    private readonly cardInvoicing: PayerCardInvoicingRepository,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly lock: PayerChangeLock,
  ) {}

  async execute(command: CancelPayerCardInvoicingCommand): Promise<void> {
    const entity = await identityOrFail(this.entities, command.legalEntityId);
    const at = this.clock.now();
    const standing = await this.standings.standingOf(command.payerCompanyId, at);
    if (standing === null) {
      throw new BillingPayerNotFoundError(command.payerCompanyId);
    }
    const payer = { id: standing.companyId, name: standing.name };
    // Sous le verrou du payeur, comme la pose : un changement remplacé
    // pendant l'annulation est relu, jamais annulé à la place d'un autre.
    await this.uow.run(async () => {
      await this.lock.lock(payer.id);
      const history = await this.cardInvoicing.load(entity.id, payer);
      const change = history.cancelScheduled({ at, staffId: command.staffId });
      await this.cardInvoicing.save(history);
      await this.events.publishTraced(
        new PayerCardInvoicingCancelledEvent(
          payer,
          { id: entity.id, name: entity.name },
          at,
          change,
        ),
      );
    });
  }
}
