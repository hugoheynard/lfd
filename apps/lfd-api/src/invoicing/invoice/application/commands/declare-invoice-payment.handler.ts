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
  NoUnpaidDeclarationToWithdrawError,
} from "../../domain/errors/invoice-payment-declaration-errors.js";
import {
  InvoicePaymentDeclarationLog,
  InvoicePaymentDeclarationsReader,
} from "../../domain/ports/invoice-payment-declarations.js";
import { InvoiceReader } from "../../domain/ports/invoice.reader.js";
import { declaredStateOf } from "../../domain/services/declared-state.js";
import { DeclareInvoicePaymentCommand } from "./declare-invoice-payment.command.js";

/**
 * Inscrit un geste « impayée », « payée » ou « retirée » sur une facture. Rien
 * n'est muté : la facture est immuable, l'état se lit sur les gestes du
 * registre (`declaredStateOf`).
 * Une fois par intention.
 *
 * @sans-journal le registre des déclarations EST la trace : chaque ligne
 *   nomme le membre du staff, l'instant et l'état déclaré, et rien n'est
 *   jamais réécrit.
 * @throws {InvoiceNotFoundError} la pièce n'existe pas.
 * @throws {CreditNotePaymentDeclarationError} c'est un avoir.
 * @throws {AcquittedInvoiceUnpaidDeclarationError} « impayée » sur une facture
 *   acquittée ; les gestes déjà inscrits ne sont pas réécrits.
 * @throws {NoUnpaidDeclarationToWithdrawError} un retrait sans impayé déclaré.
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
    private readonly declarations: InvoicePaymentDeclarationsReader,
  ) {}

  execute(command: DeclareInvoicePaymentCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: DECLARE_PAYMENT_GESTURE,
        // Le motif en fait partie : la même clé avec un autre motif est refusée,
        // au lieu d'être prise pour un rejeu qui le perdrait.
        subject: intentSubject(command.invoiceId, command.state, command.reason),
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
      if (command.state === "withdrawn") {
        const gestures = (await this.declarations.ofInvoices([invoice.id])).get(invoice.id) ?? [];
        if (declaredStateOf(gestures) !== "unpaid") {
          throw new NoUnpaidDeclarationToWithdrawError(invoice.number);
        }
      }
      await this.log.record({
        id: this.ids.next(),
        invoiceId: invoice.id,
        state: command.state,
        reason: command.reason,
        staffId: command.staffUserId,
        at: this.clock.now(),
      });
      await seal();
    });
  }
}

/** Le nom stable du geste, dans le registre des intentions. */
const DECLARE_PAYMENT_GESTURE = "accounting.declare-invoice-payment";
