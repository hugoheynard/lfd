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
import { ManualQuoteRevisedEvent } from "../../domain/events/manual-quote.events.js";
import { ManualQuoteRepository } from "../../domain/ports/manual-quote.repository.js";
import { ManualQuoteDrafting } from "../manual-quote-drafting.js";
import { ReviseManualQuoteCommand } from "./revise-manual-quote.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const REVISE_GESTURE = "accounting.manual-quote.revise";

/**
 * **Modifie un brouillon de devis** (`plan-facture-libre.md`, § 2.6) : la
 * saisie entière, montants recalculés ; la révision avance (le PDF d'avant ne
 * vaut plus). La société et le numéro ne changent pas. Seul un brouillon se
 * modifie : un devis envoyé se duplique.
 *
 * @throws {ManualQuoteNotFoundError} @throws {ManualQuoteNotDraftError}
 * @throws {ManualQuoteEntityChangedError} @throws les refus du calcul, nommés.
 */
@CommandHandler(ReviseManualQuoteCommand)
export class ReviseManualQuoteHandler implements ICommandHandler<ReviseManualQuoteCommand, void> {
  constructor(
    private readonly quotes: ManualQuoteRepository,
    private readonly drafting: ManualQuoteDrafting,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: ReviseManualQuoteCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: REVISE_GESTURE,
        subject: intentSubject(command.quoteId, command.payload),
      },
      NOTHING_TO_REPLAY,
      (seal) => {
        const at = this.clock.now();
        const today = instantToLocal(at).day;
        return this.uow.run(async () => {
          const quote = await this.quotes.loadForUpdate(command.quoteId);
          if (quote === null) {
            throw new ManualQuoteNotFoundError(command.quoteId);
          }
          quote.assertRevisable(command.payload.legalEntityId);
          const { content } = await this.drafting.contentOf(command.payload, {
            staffId: command.staffId,
            at,
            today,
          });
          quote.revise(content, at, today);
          await this.quotes.save(quote);
          await this.events.publishTraced(new ManualQuoteRevisedEvent(quote.toState(), at));
          await seal(undefined);
        });
      },
    );
  }
}
