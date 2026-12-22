import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { PrintableIdentity } from "../../../../legal-entities/channels/readings/printable-identity.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { NamedPayer } from "../../domain/entities/payer-billing-mode-history.js";
import { PayerCardInvoicingChangedEvent } from "../../domain/events/card-invoicing.events.js";
import type { LegalEntitySubject } from "../../domain/events/legal-entity.events.js";
import { BillingModeDatesReader } from "../../domain/ports/billing-mode-dates.reader.js";
import { PayerBillingModesReader } from "../../domain/ports/payer-billing-modes.reader.js";
import { PayerCardInvoicingRepository } from "../../domain/ports/payer-card-invoicing.repository.js";
import { PayerCardOrdersAwaitingInvoiceReader } from "../../domain/ports/payer-card-orders-awaiting-invoice.reader.js";
import { PayerChangeLock } from "../../domain/ports/payer-change-lock.js";
import { PayerStandingReader } from "../../domain/ports/payer-standing.reader.js";
import {
  ensureCardGroupingAllowedFor,
  requireCardInvoicingPayer,
} from "../../domain/services/card-invoicing-payer.js";
import { PayerTimeline } from "../../domain/services/payer-timeline.js";
import { cardGroupingOf, type CardGrouping } from "../../domain/value-objects/card-grouping.js";
import { identityOrFail } from "../legal-entity-support.js";
import { SetPayerCardInvoicingCommand } from "./set-payer-card-invoicing.command.js";

/**
 * Change la facture des paiements par carte d'un payeur
 * (`plan-facture-carte-regroupee.md`, § 3.2, § 8.5, § 8.6). Le domaine juge
 * qu'il est un payeur et qu'un client public n'est pas regroupé ; puis
 * l'historique date le changement sur les clôtures du MODE du payeur —
 * immédiat si aucune commande carte n'attend sa facture, sinon la prochaine
 * clôture — et refuse pendant un changement de mode programmé. Le même
 * réglage redemandé n'écrit rien.
 *
 * Sous le verrou du payeur, le même que le mode et le moyen, pris AVANT de
 * lire l'historique et les commandes : une facture carte en cours
 * d'émission tient la ligne de la commande, la lecture l'attend puis la voit
 * facturée.
 */
@CommandHandler(SetPayerCardInvoicingCommand)
export class SetPayerCardInvoicingHandler implements ICommandHandler<
  SetPayerCardInvoicingCommand,
  void
> {
  constructor(
    private readonly entities: PrintableIdentity,
    private readonly standings: PayerStandingReader,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerModes: PayerBillingModesReader,
    private readonly cardInvoicing: PayerCardInvoicingRepository,
    private readonly cardOrders: PayerCardOrdersAwaitingInvoiceReader,
    private readonly lock: PayerChangeLock,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetPayerCardInvoicingCommand): Promise<void> {
    const grouping = cardGroupingOf(command.grouping);
    const entity = await identityOrFail(this.entities, command.legalEntityId);
    const at = this.clock.now();
    const standing = await this.standings.standingOf(command.payerCompanyId, at);
    const payer = requireCardInvoicingPayer(command.payerCompanyId, standing, at);
    if (standing !== null) {
      ensureCardGroupingAllowedFor(standing, grouping);
    }
    await this.uow.run(() =>
      this.change({ id: entity.id, name: entity.name }, payer, grouping, at, command),
    );
  }

  private async change(
    entity: LegalEntitySubject,
    payer: NamedPayer,
    grouping: CardGrouping,
    at: Date,
    command: SetPayerCardInvoicingCommand,
  ): Promise<void> {
    await this.lock.lock(payer.id);
    const history = await this.cardInvoicing.load(entity.id, payer);
    const closures = PayerTimeline.of(
      await this.payerModes.segmentsOfPayer(entity.id, payer.id),
      await this.modeDates.timelinesOf(entity.id),
    );
    const change = history.change(
      grouping,
      { segmentId: this.ids.next(), at, staffId: command.staffId, reason: command.reason },
      closures,
      {
        cardOrderAwaitingInvoice: await this.cardOrders.hasCardOrderAwaitingInvoice(payer.id),
        pendingMode: closures.pendingChange(at),
      },
    );
    if (change === null) {
      return;
    }
    await this.cardInvoicing.save(history);
    await this.events.publishTraced(new PayerCardInvoicingChangedEvent(payer, entity, at, change));
  }
}
