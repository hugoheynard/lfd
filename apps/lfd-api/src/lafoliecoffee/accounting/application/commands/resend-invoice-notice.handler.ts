import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { Clock } from "../../../../platform/time/clock.js";
import { InvoiceNoticeSentMarks } from "../../domain/ports/invoice-notice-holds.js";
import { InvoiceNotFoundError } from "../../domain/errors/invoice-access-errors.js";
import {
  InvoiceNoticeNobodyToNotifyError,
  InvoiceNoticeNotForCreditNoteError,
  InvoiceNoticeResendRefusedError,
} from "../../domain/errors/invoice-notice-errors.js";
import { InvoiceById, invoiceOfRecord } from "../../../../invoicing/channels/readings/index.js";
import { InvoiceDocuments } from "../../../../invoicing/channels/documents/invoice-documents.js";
import { InvoiceNoticeSender } from "../services/invoice-notice-sender.js";
import { ResendInvoiceNoticeCommand } from "./resend-invoice-notice.command.js";

/**
 * Renvoie « Votre facture » aux destinataires d'aujourd'hui, PDF joint
 * (rendu au passage s'il manquait), sous la clé d'intention de l'écran
 * (revue, cas 4) : un double clic ne renvoie rien, un nouveau « Renvoyer »
 * porte une clé neuve et repart. Fait `invoice.notice_resent`.
 *
 * Synchrone, à la différence de l'envoi d'origine : le staff attend la
 * réponse, et un refus se lit à l'écran (409 nommé) autant qu'au journal.
 *
 * Un renvoi accepté vaut envoi d'une facture retenue (plan
 * `plan-page-procedure-de-prelevement.md`, § 14.5, S2) : `sent_at` est posé
 * dans le sceau, avec la trace ; un refus ne le pose pas.
 *
 * @throws {InvoiceNotFoundError} la pièce n'existe pas.
 * @throws {InvoiceNoticeNotForCreditNoteError} c'est un avoir.
 * @throws {InvoiceNoticeNobodyToNotifyError} personne à prévenir, rien n'est parti.
 * @throws {InvoiceNoticeResendRefusedError} le fournisseur a refusé un envoi (journalisé).
 */
@CommandHandler(ResendInvoiceNoticeCommand)
export class ResendInvoiceNoticeHandler implements ICommandHandler<
  ResendInvoiceNoticeCommand,
  void
> {
  constructor(
    private readonly invoices: InvoiceById,
    private readonly documents: InvoiceDocuments,
    private readonly sender: InvoiceNoticeSender,
    private readonly intents: OncePerIntent,
    private readonly marks: InvoiceNoticeSentMarks,
    private readonly clock: Clock,
  ) {}

  execute(command: ResendInvoiceNoticeCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "accounting.resend-invoice-notice",
        subject: intentSubject(command.invoiceId),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.resend(command, seal),
    );
  }

  private async resend(
    command: ResendInvoiceNoticeCommand,
    seal: (result: void) => Promise<void>,
  ): Promise<void> {
    const invoice = await invoiceOfRecord(await this.invoices.byId(command.invoiceId));
    if (invoice === null) {
      throw new InvoiceNotFoundError(command.invoiceId);
    }
    const number = invoice.toState().number;
    if (invoice.isCreditNote) {
      throw new InvoiceNoticeNotForCreditNoteError(number);
    }
    const document = await this.documents.ensureRendered(invoice.id);
    const outcome = await this.sender.resend(invoice.id, document, command.intentKey, async () => {
      await seal(undefined);
      await this.marks.markSent(invoice.id, this.clock.now());
    });
    if (outcome === null) {
      throw new InvoiceNotFoundError(command.invoiceId);
    }
    if (outcome.recipients.length === 0) {
      throw new InvoiceNoticeNobodyToNotifyError(number);
    }
    if (outcome.failure !== null) {
      throw new InvoiceNoticeResendRefusedError(number, outcome.failure);
    }
  }
}
