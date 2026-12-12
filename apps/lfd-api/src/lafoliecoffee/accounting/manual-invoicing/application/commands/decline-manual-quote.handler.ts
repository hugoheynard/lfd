import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import { Clock } from "../../../../../platform/time/clock.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { ManualQuoteNotFoundError } from "../../domain/errors/manual-quote-errors.js";
import { ManualQuoteDeclinedEvent } from "../../domain/events/manual-quote.events.js";
import { ManualQuoteRepository } from "../../domain/ports/manual-quote.repository.js";
import { DeclineManualQuoteCommand } from "./decline-manual-quote.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const DECLINE_GESTURE = "accounting.manual-quote.decline";

/**
 * **Le client a refusé le devis** (`plan-facture-libre.md`, § 2.6) : un état
 * final, avec son motif. Un devis expiré ne se refuse plus — il l'est déjà.
 *
 * @throws {ManualQuoteNotFoundError} @throws {ManualQuoteDeclineReasonMissingError}
 * @throws {ManualQuoteStillDraftError} @throws {ManualQuoteClosedError} @throws {ManualQuoteExpiredError}
 */
@CommandHandler(DeclineManualQuoteCommand)
export class DeclineManualQuoteHandler implements ICommandHandler<DeclineManualQuoteCommand, void> {
  constructor(
    private readonly quotes: ManualQuoteRepository,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: DeclineManualQuoteCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: DECLINE_GESTURE,
        subject: intentSubject(command.quoteId, command.reason),
      },
      NOTHING_TO_REPLAY,
      (seal) => {
        const at = this.clock.now();
        return this.uow.run(async () => {
          const quote = await this.quotes.loadForUpdate(command.quoteId);
          if (quote === null) {
            throw new ManualQuoteNotFoundError(command.quoteId);
          }
          quote.decline(command.reason, at, instantToLocal(at).day);
          await this.quotes.save(quote);
          await this.events.publishTraced(new ManualQuoteDeclinedEvent(quote.toState(), at));
          await seal(undefined);
        });
      },
    );
  }
}
