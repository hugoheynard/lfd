import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import { Clock } from "../../../../../platform/time/clock.js";
import {
  CREATED_ID_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { ManualQuoteNotFoundError } from "../../domain/errors/manual-quote-errors.js";
import { ManualQuotesReader } from "../../domain/ports/manual-quote.repository.js";
import { ManualQuoteOpening } from "../manual-quote-opening.js";
import { manualQuotePayloadOf } from "../manual-quote-payload.js";
import { DuplicateManualQuoteCommand } from "./duplicate-manual-quote.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const DUPLICATE_GESTURE = "accounting.manual-quote.duplicate";

/**
 * **Duplique un devis en un brouillon neuf** (`plan-facture-libre.md`, § 2.6) —
 * le geste de sortie d'un devis envoyé, expiré, refusé ou facturé : la même
 * saisie, le même acheteur, un numéro neuf, la validité par défaut de la
 * société comptée d'aujourd'hui. Les montants sont RECALCULÉS : le brouillon
 * prend les articles et les taux du jour, et se relit avant d'être envoyé.
 *
 * @throws {ManualQuoteNotFoundError} @throws les refus du calcul, nommés.
 */
@CommandHandler(DuplicateManualQuoteCommand)
export class DuplicateManualQuoteHandler implements ICommandHandler<
  DuplicateManualQuoteCommand,
  string
> {
  constructor(
    private readonly quotes: ManualQuotesReader,
    private readonly opening: ManualQuoteOpening,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: DuplicateManualQuoteCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: DUPLICATE_GESTURE,
        subject: intentSubject(command.quoteId),
      },
      CREATED_ID_REPLAY,
      async (seal) => {
        const source = await this.quotes.byId(command.quoteId);
        if (source === null) {
          throw new ManualQuoteNotFoundError(command.quoteId);
        }
        const { validUntil: _validUntil, ...payload } = manualQuotePayloadOf(source);
        const at = this.clock.now();
        const context = { staffId: command.staffId, at, today: instantToLocal(at).day };
        return this.uow.run(async () => {
          const id = await this.opening.open(payload, context, {
            id: source.id,
            name: source.number,
          });
          await seal(id);
          return id;
        });
      },
    );
  }
}
