import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { Clock } from "../../../../platform/time/clock.js";
import { InvoiceNotFoundError } from "../../domain/errors/invoice-not-found.error.js";
import {
  AcquittedInvoiceUnpaidDeclarationError,
  CreditNotePaymentDeclarationError,
} from "../../domain/errors/invoice-payment-declaration-errors.js";
import { InvoicePaymentDeclarationLog } from "../../domain/ports/invoice-payment-declarations.js";
import { InvoiceReader } from "../../domain/ports/invoice.reader.js";
import { DeclareInvoicePaymentCommand } from "./declare-invoice-payment.command.js";

/**
 * Inscrit un geste « impayée » ou « payée » sur une facture. Rien n'est muté :
 * la facture est immuable, l'état se lit sur le dernier geste du registre.
 * Une fois par intention.
 *
 * @sans-journal le registre des déclarations EST la trace : chaque ligne
 *   nomme le membre du staff, l'instant et l'état déclaré, et rien n'est
 *   jamais réécrit.
 * @throws {InvoiceNotFoundError} la pièce n'existe pas.
 * @throws {CreditNotePaymentDeclarationError} c'est un avoir.
 * @throws {AcquittedInvoiceUnpaidDeclarationError} « impayée » sur une facture
 *   acquittée ; les gestes déjà inscrits ne sont pas réécrits.
 */
@CommandHandler(DeclareInvoicePaymentCommand)
export class DeclareInvoicePaymentHandler implements ICommandHandler<
  DeclareInvoicePaymentCommand,
  void
> {
  constructor(
    private readonly invoices: InvoiceReader,
    private readonly log: InvoicePaymentDeclarationLog,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  execute(command: DeclareInvoicePaymentCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: DECLARE_PAYMENT_GESTURE,
        subject: intentSubject(command.invoiceId, command.state),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.declare(command, seal),
    );
  }

  private async declare(
    command: DeclareInvoicePaymentCommand,
    seal: () => Promise<void>,
  ): Promise<void> {
    const invoice = await this.invoices.byId(command.invoiceId);
    if (invoice === null) {
      throw new InvoiceNotFoundError(command.invoiceId);
    }
    if (invoice.isCreditNote) {
      throw new CreditNotePaymentDeclarationError(invoice.toState().number);
    }
    if (command.state === "unpaid" && invoice.isAcquitted) {
      throw new AcquittedInvoiceUnpaidDeclarationError(invoice.number);
    }
    await this.uow.run(async () => {
      await this.log.record({
        id: this.ids.next(),
        invoiceId: invoice.id,
        state: command.state,
        staffId: command.staffUserId,
        at: this.clock.now(),
      });
      await seal();
    });
  }
}

/** Le nom stable du geste, dans le registre des intentions. */
const DECLARE_PAYMENT_GESTURE = "accounting.declare-invoice-payment";
