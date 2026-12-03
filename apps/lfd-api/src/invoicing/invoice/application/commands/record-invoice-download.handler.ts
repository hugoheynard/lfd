import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { Clock } from "../../../../platform/time/clock.js";
import { InvoiceNotFoundError } from "../../domain/errors/invoice-not-found.error.js";
import { InvoiceDownloadLog } from "../../domain/ports/invoice-download-log.js";
import { InvoiceReader } from "../../domain/ports/invoice.reader.js";
import { RecordInvoiceDownloadCommand } from "./record-invoice-download.command.js";

/**
 * Inscrit au journal qu'un membre du staff a téléchargé le PDF de ces pièces
 * — une, ou celles d'un zip —, pour le récap des factures (« par X le … »).
 * Une fois par intention : un double envoi du même clic n'écrit rien de plus ;
 * un nouveau téléchargement porte une clé neuve.
 *
 * @sans-journal le journal des téléchargements EST la trace : une ligne par
 *   pièce, qui nomme le membre du staff et l'instant.
 * @throws {InvoiceNotFoundError} une des pièces n'existe pas ; rien n'est écrit.
 */
@CommandHandler(RecordInvoiceDownloadCommand)
export class RecordInvoiceDownloadHandler implements ICommandHandler<
  RecordInvoiceDownloadCommand,
  void
> {
  constructor(
    private readonly invoices: InvoiceReader,
    private readonly log: InvoiceDownloadLog,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  execute(command: RecordInvoiceDownloadCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: RECORD_DOWNLOAD_GESTURE,
        subject: intentSubject("invoice-downloads", [...command.invoiceIds].sort()),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.record(command, seal),
    );
  }

  private async record(
    command: RecordInvoiceDownloadCommand,
    seal: () => Promise<void>,
  ): Promise<void> {
    const invoiceIds = [...new Set(command.invoiceIds)];
    const read = await Promise.all(invoiceIds.map((id) => this.invoices.byId(id)));
    const missing = invoiceIds.find((_, index) => read[index] === null);
    if (missing !== undefined) {
      throw new InvoiceNotFoundError(missing);
    }
    const at = this.clock.now();
    await this.uow.run(async () => {
      await this.log.record(
        invoiceIds.map((invoiceId) => ({
          id: this.ids.next(),
          invoiceId,
          staffId: command.staffUserId,
          at,
        })),
      );
      await seal();
    });
  }
}

/** Le nom stable du geste, dans le registre des intentions. */
const RECORD_DOWNLOAD_GESTURE = "accounting.record-invoice-download";
