import { Injectable, Logger } from "@nestjs/common";

import { AfterCommit } from "../../../../platform/database/after-commit.js";
import { BackgroundWork } from "../../../../platform/events/background-work.js";
import type { DurableDelivery } from "../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../platform/outbox/durable-handler.js";
import { INVOICE_ISSUED, InvoiceIssuedFact } from "../../../../invoicing/channels/facts/index.js";
import { InvoiceDocuments } from "../../../../invoicing/channels/documents/invoice-documents.js";
import { InvoiceById } from "../../../../invoicing/channels/readings/invoice-by-id.js";
import { LAFOLIECOFFEE_ISSUING_APPLICATION } from "../../domain/services/issuing-application.js";
import { InvoiceNoticeHoldReader } from "../../domain/ports/invoice-notice-holds.js";
import { InvoiceNoticeSender } from "../services/invoice-notice-sender.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const SEND_INVOICE_NOTICE = "accounting.send-invoice-notice";

/**
 * **« Votre facture FA-… » part** — l'abonné durable du fait
 * `invoice.issued` (plan `facture-emise.md`, Q3). Le fait
 * est écrit dans la transaction qui a pris le numéro ; le relais le livre
 * après sa validation, et le balayage du cron rattrape un réveil manqué.
 *
 * Même patron que `SendCollectionNotice` : seul le décodage se fait dans la
 * transaction du reçu ; le rendu se fait APRÈS, hors transaction, puis les
 * demandes d'e-mail et leur fait (`invoice.notice_sent` = demandé |
 * `invoice.notice_failed` = personne à prévenir) s'écrivent ensemble — le bloc
 * `mail` envoie après la validation (S2d). Le résultat réel se lit au suivi.
 *
 * **Le PDF d'abord, puis l'e-mail** (E3b) : l'envoi attend le rendu
 * (`InvoiceDocuments.ensureRendered`, idempotent — une pièce déjà rendue rend
 * son PDF rangé) et part avec la pièce jointe. Un seul abonné pour les deux,
 * pour qu'ils ne se courent pas après sur la même pièce. Un rendu en échec
 * est journalisé, et l'e-mail part quand même, sans pièce : la facture ne
 * dépend pas de son PDF pour être due.
 *
 * **Une facture retenue n'envoie rien** (plan
 * `plan-page-procedure-de-prelevement.md`, § 14.5, S3) : émise interrupteur
 * coupé, son e-mail attend « Envoyer aux clients ». La retenue se lit ICI,
 * dans la transaction du reçu — une lecture en échec lève, le reçu n'est pas
 * validé, et le relais rejoue. Le PDF est rendu quand même : la facture est
 * dans « Mes factures » dès son émission. Une facture sans retenue (le mode
 * automatique, ou émise avant la retenue) part comme toujours.
 *
 * **Seules les pièces de La Folie Coffee** : `invoice.issued` est publié pour
 * toute application qui facture (Folie Event aussi, `plan-e5.md`, § 12.5). Une
 * pièce vendue par une autre application est ignorée — ni rendu, ni e-mail,
 * ni `invoice.notice_failed` : elle n'est pas la sienne, et son application
 * la rend elle-même. Une pièce introuvable est ignorée de même.
 *
 * ⚠️ Un redémarrage entre la validation du reçu et l'envoi ne laisse aucune
 * trace d'envoi au journal : la facture, elle, reste dans « Mes factures ».
 * Le staff peut renvoyer l'e-mail (`ResendInvoiceNoticeCommand`, E6 (b)).
 */
@Injectable()
@DurableHandler({ type: INVOICE_ISSUED, subscriber: SEND_INVOICE_NOTICE })
export class SendInvoiceNotice implements DurableSubscriber {
  private readonly logger = new Logger(SendInvoiceNotice.name);

  constructor(
    private readonly invoices: InvoiceById,
    private readonly documents: InvoiceDocuments,
    private readonly sender: InvoiceNoticeSender,
    private readonly holds: InvoiceNoticeHoldReader,
    private readonly afterCommit: AfterCommit,
    private readonly work: BackgroundWork,
  ) {}

  async handle(delivery: DurableDelivery): Promise<void> {
    const fact = InvoiceIssuedFact.fromPayload(delivery.payload);
    const record = await this.invoices.byId(fact.invoiceId);
    if (record?.issuingApplication !== LAFOLIECOFFEE_ISSUING_APPLICATION) {
      return;
    }
    const held = await this.holds.isUnsent(fact.invoiceId);
    const work = held ? this.renderLogged(fact.invoiceId) : this.sendLogged(fact.invoiceId);
    this.afterCommit.defer(() => this.work.track(work(), SEND_INVOICE_NOTICE), SEND_INVOICE_NOTICE);
  }

  /** La facture retenue : son PDF seulement. Ne lève jamais. */
  private renderLogged(invoiceId: string): () => Promise<void> {
    return async () => {
      try {
        await this.documents.ensureRendered(invoiceId);
      } catch (cause: unknown) {
        this.logger.error(`Facture ${invoiceId} : PDF non rendu (e-mail retenu)`, cause);
      }
    };
  }

  /** Ne lève jamais : l'issue est au journal, un incident est journalisé. */
  private sendLogged(invoiceId: string): () => Promise<void> {
    return async () => {
      try {
        const document = await this.documents.ensureRendered(invoiceId);
        await this.sender.send(invoiceId, document);
      } catch (cause: unknown) {
        this.logger.error(`Facture ${invoiceId} : e-mail « votre facture » non envoyé`, cause);
      }
    };
  }
}
