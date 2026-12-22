import { RETAIL_SALE_OUTCOMES, type RetailSaleRetryView } from "@lfd/backoffice-contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  OncePerIntent,
  readIntentChoice,
  readIntentString,
  type IntentCodec,
} from "../../../../../platform/intent/once-per-intent.js";
import { RetailSaleRecorder } from "../services/retail-sale-recorder.js";
import { RetryRetailSaleCommand } from "./retry-retail-sale.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const RETRY_GESTURE = "accounting.retry-retail-sale";

/** Le registre ne range que des chaînes : une issue sans message y est vide. */
const OUTCOME_REPLAY: IntentCodec<RetailSaleRetryView> = {
  write: (view) => ({ outcome: view.outcome, message: view.message ?? "" }),
  read: (record, gesture) => {
    const message = readIntentString(record, "message", gesture);
    return {
      outcome: readIntentChoice(record, "outcome", gesture, RETAIL_SALE_OUTCOMES),
      message: message === "" ? null : message,
    };
  },
};

/**
 * **« Réessayer »** : le même passage que les faits durables, qui relit tout, la
 * date de départ comprise. Le même clic renvoyé rend la même issue ; un clic
 * neuf rejuge.
 *
 * @throws {RetailSaleOrderNotFoundError}
 */
@CommandHandler(RetryRetailSaleCommand)
export class RetryRetailSaleHandler implements ICommandHandler<
  RetryRetailSaleCommand,
  RetailSaleRetryView
> {
  constructor(
    private readonly recorder: RetailSaleRecorder,
    private readonly intents: OncePerIntent,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: RetryRetailSaleCommand): Promise<RetailSaleRetryView> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: RETRY_GESTURE,
        subject: intentSubject(command.orderId),
      },
      OUTCOME_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const view = await this.recorder.record(command.orderId);
          await seal(view);
          return view;
        }),
    );
  }
}
