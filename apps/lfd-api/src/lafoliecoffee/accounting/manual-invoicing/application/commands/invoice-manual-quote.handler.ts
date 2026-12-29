import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { ManualQuoteNotFoundError } from "../../domain/errors/manual-quote-errors.js";
import { ManualQuoteRepository } from "../../domain/ports/manual-quote.repository.js";
import {
  CREATED_ID_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import type { ManualQuote } from "../../domain/entities/manual-quote.js";
import { ManualQuoteInvoicedEvent } from "../../domain/events/manual-quote.events.js";
import { ManualInvoiceSettingsReader } from "../../domain/ports/manual-invoice-settings.repository.js";
import { ManualInvoiceEmission } from "../manual-invoice-emission.js";
import { ManualInvoicePreparation } from "../manual-invoice-preparation.js";
import { InvoiceManualQuoteCommand } from "./invoice-manual-quote.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const INVOICE_GESTURE = "accounting.manual-quote.invoice";

/**
 * **« Facturer ce devis »** (`plan-facture-libre.md`, § 2.6, § 2.9) : émet la
 * facture libre en RECOPIANT les montants figés du devis, sans rien
 * recalculer — même si un article ou un taux a changé depuis ; l'agrégat de
 * la facture revérifie que lignes, remises, frais et totaux s'accordent et
 * refuse en le nommant sinon. L'acheteur est relu (le même client, le même
 * ponctuel), l'échéance comptée du jour de la facture.
 *
 * Dans UNE transaction, devis verrouillé : la facture (numéro compris), son
 * activité, le devis passé `invoiced` avec l'id de la facture, les faits et le
 * sceau. Un second geste concurrent attend le verrou puis voit le devis
 * facturé ; `invoice_id` unique tient la même règle en base. Un devis expiré
 * se refuse avant le numéro.
 *
 * Le choix comptable se fait ici, pas sur le devis (Hugo, 2026-12-29) ; sans
 * lui, l'activité que le devis porte.
 *
 * Un brouillon passe en facture par le même geste, sans être envoyé.
 *
 * @throws {ManualQuoteNotFoundError}
 * @throws {ManualQuoteClosedError} @throws {ManualQuoteExpiredError}
 * @throws les refus de l'acheteur, du moyen et de l'émission, nommés.
 */
@CommandHandler(InvoiceManualQuoteCommand)
export class InvoiceManualQuoteHandler implements ICommandHandler<
  InvoiceManualQuoteCommand,
  string
> {
  constructor(
    private readonly quotes: ManualQuoteRepository,
    private readonly preparation: ManualInvoicePreparation,
    private readonly emission: ManualInvoiceEmission,
    private readonly settings: ManualInvoiceSettingsReader,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  execute(command: InvoiceManualQuoteCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: INVOICE_GESTURE,
        subject: intentSubject(command.quoteId, command.activityId ?? ""),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const quote = await this.quotes.loadForUpdate(command.quoteId);
          if (quote === null) {
            throw new ManualQuoteNotFoundError(command.quoteId);
          }
          const invoiceId = await this.invoice(quote, command);
          await seal(invoiceId);
          return invoiceId;
        }),
    );
  }

  private async invoice(
    quote: ManualQuote,
    { activityId, staffId }: InvoiceManualQuoteCommand,
  ): Promise<string> {
    const at = this.clock.now();
    const today = instantToLocal(at).day;
    quote.assertInvoiceable(today);
    const state = quote.toState();
    const [context, settings] = await Promise.all([
      this.preparation.contextOf(activityId ?? state.activityId, state.legalEntityId),
      this.settings.of(state.legalEntityId),
    ]);
    const invoiceId = this.ids.next();
    const invoice = await this.emission.emit({
      invoiceId,
      legalEntityId: state.legalEntityId,
      context,
      buyer: state.buyer,
      payment: { choice: state.payment },
      deliveryPeriod: { start: state.deliveredOn, end: state.deliveredUntil },
      deliveryAddressLines:
        state.deliveryAddressLines.length === 0 ? null : state.deliveryAddressLines,
      body: state.amounts,
      settings,
      staffId,
      at,
      issuedOn: today,
    });
    quote.markInvoiced(invoiceId, at, today);
    await this.quotes.save(quote);
    await this.events.publishTraced(
      new ManualQuoteInvoicedEvent(quote.toState(), invoice.toState().number, at),
    );
    return invoiceId;
  }
}
