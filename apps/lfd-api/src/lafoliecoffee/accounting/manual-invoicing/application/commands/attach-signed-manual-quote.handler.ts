import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { ScannedDocument } from "../../../../../platform/shared/documents/scanned-document.js";
import { CustomerDocumentStore } from "../../../../../platform/storage/customer-document-store.js";
import { Clock } from "../../../../../platform/time/clock.js";
import {
  ManualQuote,
  type ManualQuoteState,
  type SignedManualQuote,
} from "../../domain/entities/manual-quote.js";
import { ManualQuoteNotFoundError } from "../../domain/errors/manual-quote-errors.js";
import { ManualQuoteSignedReceivedEvent } from "../../domain/events/manual-quote.events.js";
import {
  ManualQuoteRepository,
  ManualQuotesReader,
} from "../../domain/ports/manual-quote.repository.js";
import { AttachSignedManualQuoteCommand } from "./attach-signed-manual-quote.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const ATTACH_SIGNED_GESTURE = "accounting.manual-quote.attach-signed";

/**
 * **Joint l'exemplaire signé par le client** : un PDF ou une photo, jugé sur ses
 * octets (`ScannedDocument`).
 *
 * Le devis juge AVANT qu'un octet parte au stockage, puis à nouveau sous verrou.
 * Chaque dépôt a sa clé : un exemplaire remplacé reste rangé, une pièce que le
 * client peut opposer ne s'efface pas.
 *
 * @hors-transaction le rangement au stockage est un appel réseau.
 *
 * @throws {ManualQuoteNotFoundError} @throws {InvalidScannedDocumentError}
 * @throws {ManualQuoteSignedAfterDeclineError} @throws {ManualQuoteValidityPastError}
 */
@CommandHandler(AttachSignedManualQuoteCommand)
export class AttachSignedManualQuoteHandler implements ICommandHandler<
  AttachSignedManualQuoteCommand,
  void
> {
  constructor(
    private readonly quotes: ManualQuoteRepository,
    private readonly reader: ManualQuotesReader,
    private readonly store: CustomerDocumentStore,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  execute(command: AttachSignedManualQuoteCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: ATTACH_SIGNED_GESTURE,
        subject: intentSubject(command.quoteId, command.fileName, command.bytes),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.attach(command, seal),
    );
  }

  private async attach(
    command: AttachSignedManualQuoteCommand,
    seal: (result: undefined) => Promise<void>,
  ): Promise<void> {
    const document = ScannedDocument.create(command.fileName, command.bytes);
    const at = this.clock.now();
    const today = instantToLocal(at).day;
    const known = await this.reader.byId(command.quoteId);
    if (known === null) {
      throw new ManualQuoteNotFoundError(command.quoteId);
    }
    const signed: SignedManualQuote = {
      key: this.keyOf(known),
      fileName: document.fileName,
      contentType: document.contentType,
      receivedAt: at,
      staffId: command.staffId,
    };
    ManualQuote.restore(known).receiveSigned(signed, today);
    await this.store.save(signed.key, {
      bytes: document.bytes,
      contentType: document.contentType,
    });
    await this.uow.run(async () => {
      const quote = await this.quotes.loadForUpdate(command.quoteId);
      if (quote === null) {
        throw new ManualQuoteNotFoundError(command.quoteId);
      }
      quote.receiveSigned(signed, today);
      await this.quotes.save(quote);
      await this.events.publishTraced(
        new ManualQuoteSignedReceivedEvent(quote.toState(), signed.fileName, at),
      );
      await seal(undefined);
    });
  }

  private keyOf(quote: Pick<ManualQuoteState, "legalEntityId" | "number">): string {
    return `manual-quotes/${quote.legalEntityId}/${quote.number}-signe-${this.ids.next()}`;
  }
}
