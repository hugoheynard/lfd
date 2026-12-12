import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import { Clock } from "../../../../../platform/time/clock.js";
import {
  CREATED_ID_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { ManualQuoteOpening } from "../manual-quote-opening.js";
import { CreateManualQuoteCommand } from "./create-manual-quote.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const CREATE_GESTURE = "accounting.manual-quote.create";

/**
 * **Crée un devis libre en brouillon** (`plan-facture-libre.md`, § 2.6) :
 * la saisie de la facture libre et sa validité (défaut : celle de la
 * société), les montants calculés et figés, le numéro `DV-…`. Dans UNE
 * transaction : l'acheteur ponctuel créé au besoin, le rang, le devis, le
 * fait au journal et le sceau de l'intention.
 *
 * @throws les refus du calcul, de l'acheteur, de la validité et du numéro, nommés.
 */
@CommandHandler(CreateManualQuoteCommand)
export class CreateManualQuoteHandler implements ICommandHandler<CreateManualQuoteCommand, string> {
  constructor(
    private readonly opening: ManualQuoteOpening,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: CreateManualQuoteCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: CREATE_GESTURE,
        subject: intentSubject("manual-quote", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => {
        const at = this.clock.now();
        const context = { staffId: command.staffId, at, today: instantToLocal(at).day };
        return this.uow.run(async () => {
          const id = await this.opening.open(command.payload, context, null);
          await seal(id);
          return id;
        });
      },
    );
  }
}
