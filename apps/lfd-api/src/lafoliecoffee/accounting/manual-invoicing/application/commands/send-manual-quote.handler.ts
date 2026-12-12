import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { ManualQuoteNotFoundError } from "../../domain/errors/manual-quote-errors.js";
import { ManualQuoteRepository } from "../../domain/ports/manual-quote.repository.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { DurablePublisher } from "../../../../../platform/outbox/durable-publisher.js";
import { ManualQuoteNoticeRequestedFact } from "../../domain/events/manual-quote-notice-requested.fact.js";
import { ManualQuoteSentEvent } from "../../domain/events/manual-quote.events.js";
import { ManualInvoiceSettingsReader } from "../../domain/ports/manual-invoice-settings.repository.js";
import { SendManualQuoteCommand } from "./send-manual-quote.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const SEND_GESTURE = "accounting.manual-quote.send";

/**
 * **Envoie un devis** (`plan-facture-libre.md`, § 2.6, § 2.12 decies) : il
 * passe `sent` et ne se modifie plus. Son e-mail suit l'interrupteur de la
 * société — aucun e-mail de la finance sans interrupteur (Hugo) : en envoi
 * automatique, le fait durable `manual_quote.notice_requested` part dans la
 * même transaction et l'abonné envoie, PDF joint ; en envoi manuel, le détail
 * porte « Envoyer le devis ».
 *
 * @throws {ManualQuoteNotFoundError} @throws {ManualQuoteNotDraftError}
 * @throws {ManualQuoteValidityPastError}
 */
@CommandHandler(SendManualQuoteCommand)
export class SendManualQuoteHandler implements ICommandHandler<SendManualQuoteCommand, void> {
  constructor(
    private readonly quotes: ManualQuoteRepository,
    private readonly settings: ManualInvoiceSettingsReader,
    private readonly events: DomainEventPublisher,
    private readonly durable: DurablePublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: SendManualQuoteCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: SEND_GESTURE,
        subject: intentSubject(command.quoteId),
      },
      NOTHING_TO_REPLAY,
      (seal) => {
        const at = this.clock.now();
        return this.uow.run(async () => {
          const quote = await this.quotes.loadForUpdate(command.quoteId);
          if (quote === null) {
            throw new ManualQuoteNotFoundError(command.quoteId);
          }
          const sending = (await this.settings.of(quote.toState().legalEntityId)).noticeSending;
          quote.send(at, instantToLocal(at).day, sending === "automatic");
          await this.quotes.save(quote);
          await this.events.publishTraced(new ManualQuoteSentEvent(quote.toState(), sending, at));
          if (sending === "automatic") {
            await this.durable.publish(
              new ManualQuoteNoticeRequestedFact(quote.id, command.intentKey).durableFact(),
            );
          }
          await seal(undefined);
        });
      },
    );
  }
}
