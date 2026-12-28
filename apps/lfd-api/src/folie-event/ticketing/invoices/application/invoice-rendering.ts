import { Injectable, Logger } from "@nestjs/common";

import { InvoiceDocuments } from "../../../../invoicing/channels/documents/invoice-documents.js";
import { AfterCommit } from "../../../../platform/database/after-commit.js";
import { BackgroundWork } from "../../../../platform/events/background-work.js";

const RENDER_LABEL = "folie-event.render-invoice";

/**
 * **Le PDF d'une facture de billets**, rendu après la validation de la
 * transaction qui l'a émise : le rendu range un fichier, et aucun appel
 * réseau ne tient une transaction (`network-outside-transaction`). Le
 * commerce ne rend que ses propres pièces ; un rendu en échec est journalisé,
 * et le téléchargement par « mes billets » le refait (`ensureRendered` est
 * idempotent).
 */
@Injectable()
export class InvoiceRendering {
  private readonly logger = new Logger(InvoiceRendering.name);

  constructor(
    private readonly documents: InvoiceDocuments,
    private readonly afterCommit: AfterCommit,
    private readonly work: BackgroundWork,
  ) {}

  afterCommitOf(invoiceId: string): void {
    this.afterCommit.defer(
      () => this.work.track(this.renderLogged(invoiceId), RENDER_LABEL),
      RENDER_LABEL,
    );
  }

  /** Ne lève jamais : un échec est journalisé. */
  private async renderLogged(invoiceId: string): Promise<void> {
    try {
      await this.documents.ensureRendered(invoiceId);
    } catch (cause: unknown) {
      this.logger.error(`Facture ${invoiceId} : PDF non rendu`, cause);
    }
  }
}
