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
import { ManualQuoteNoticeNoRecipientError } from "../../domain/errors/manual-quote-errors.js";
import { ManualQuoteNoticeRequestedFact } from "../../domain/events/manual-quote-notice-requested.fact.js";
import { ManualQuoteNoticeRequestedEvent } from "../../domain/events/manual-quote.events.js";
import { ManualQuoteAddressees } from "../manual-quote-addressees.js";
import { SendManualQuoteNoticeCommand } from "./send-manual-quote-notice.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const SEND_NOTICE_GESTURE = "accounting.manual-quote.send-notice";

/**
 * **« Envoyer le devis »** (`plan-facture-libre.md`, § 2.12 decies) : l'e-mail
 * d'un devis envoyé en envoi manuel. Dans UNE transaction : `notice_requested_at`
 * posé par l'agrégat (une seule fois), le fait au journal, le fait durable
 * que l'abonné envoie après la validation, le sceau de l'intention. Personne
 * à qui l'envoyer se refuse avant d'écrire.
 *
 * @throws {ManualQuoteNotFoundError} @throws {ManualQuoteNoticeNoRecipientError}
 * @throws {ManualQuoteNoticeAlreadyRequestedError} @throws {ManualQuoteStillDraftError}
 * @throws {ManualQuoteClosedError} @throws {ManualQuoteExpiredError}
 */
@CommandHandler(SendManualQuoteNoticeCommand)
export class SendManualQuoteNoticeHandler implements ICommandHandler<
  SendManualQuoteNoticeCommand,
  void
> {
  constructor(
    private readonly quotes: ManualQuoteRepository,
    private readonly addressees: ManualQuoteAddressees,
    private readonly events: DomainEventPublisher,
    private readonly durable: DurablePublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: SendManualQuoteNoticeCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: SEND_NOTICE_GESTURE,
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
          const state = quote.toState();
          if ((await this.addressees.of(state)).length === 0) {
            throw new ManualQuoteNoticeNoRecipientError(
              state.number,
              state.buyer.kind !== "company",
            );
          }
          quote.requestNotice(at, instantToLocal(at).day);
          await this.quotes.save(quote);
          await this.events.publishTraced(new ManualQuoteNoticeRequestedEvent(quote.toState(), at));
          await this.durable.publish(
            new ManualQuoteNoticeRequestedFact(quote.id, command.intentKey).durableFact(),
          );
          await seal(undefined);
        });
      },
    );
  }
}
