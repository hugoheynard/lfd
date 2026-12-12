import { Injectable, Logger } from "@nestjs/common";

import { AfterCommit } from "../../../../../platform/database/after-commit.js";
import { BackgroundWork } from "../../../../../platform/events/background-work.js";
import type { DurableDelivery } from "../../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../../platform/outbox/durable-handler.js";
import {
  MANUAL_QUOTE_NOTICE_REQUESTED,
  ManualQuoteNoticeRequestedFact,
} from "../../domain/events/manual-quote-notice-requested.fact.js";
import { ManualQuotesReader } from "../../domain/ports/manual-quote.repository.js";
import { ManualQuoteDocuments } from "../manual-quote-documents.js";
import { ManualQuoteNoticeSender } from "../manual-quote-notice-sender.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const SEND_MANUAL_QUOTE_NOTICE = "accounting.send-manual-quote-notice";

/**
 * **« Votre devis DV-… » part** — l'abonné durable de
 * `manual_quote.notice_requested` (`plan-facture-libre.md`, § 2.12 decies),
 * sur le patron de `SendPeriodQuote` : le décodage dans la transaction du
 * reçu ; le rendu et le rangement du PDF APRÈS, hors transaction (réseau),
 * puis la demande d'e-mail. Le PDF d'abord : un devis ne part pas sans lui.
 * Sans destinataire, rien ne part — le détail du devis le dit.
 */
@Injectable()
@DurableHandler({ type: MANUAL_QUOTE_NOTICE_REQUESTED, subscriber: SEND_MANUAL_QUOTE_NOTICE })
export class SendManualQuoteNotice implements DurableSubscriber {
  private readonly logger = new Logger(SendManualQuoteNotice.name);

  constructor(
    private readonly quotes: ManualQuotesReader,
    private readonly documents: ManualQuoteDocuments,
    private readonly sender: ManualQuoteNoticeSender,
    private readonly afterCommit: AfterCommit,
    private readonly work: BackgroundWork,
  ) {}

  handle(delivery: DurableDelivery): Promise<void> {
    const fact = ManualQuoteNoticeRequestedFact.fromPayload(delivery.payload);
    this.afterCommit.defer(
      () => this.work.track(this.sendLogged(fact.quoteId), SEND_MANUAL_QUOTE_NOTICE),
      SEND_MANUAL_QUOTE_NOTICE,
    );
    return Promise.resolve();
  }

  /** Ne lève jamais : un incident est journalisé. */
  private async sendLogged(quoteId: string): Promise<void> {
    try {
      const quote = await this.quotes.byId(quoteId);
      if (quote === null || quote.state === "draft") {
        return;
      }
      await this.sender.send(quote, await this.documents.ensure(quote));
    } catch (cause: unknown) {
      this.logger.error(`Devis ${quoteId} : e-mail « Votre devis » non envoyé`, cause);
    }
  }
}
