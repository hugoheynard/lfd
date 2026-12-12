import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  CREATED_ID_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { AccountingActivity } from "../../domain/entities/accounting-activity.js";
import { AccountingActivityOpenedEvent } from "../../domain/events/accounting-activity.events.js";
import { AccountingActivityRepository } from "../../domain/ports/accounting-activity.repository.js";
import { CreateAccountingActivityCommand } from "./create-accounting-activity.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const OPEN_GESTURE = "accounting.activity.open";

/**
 * **Ouvre une activité** (Finance, `plan-facture-libre.md`, § 2.8), sans
 * compte : ses comptes de produit s'ajoutent ensuite, version par version.
 * L'activité et son fait au journal partent dans une transaction.
 *
 * @throws {InvalidManualInvoicingReferenceError} un nom vide.
 * @throws {AccountingActivityNameTakenError}
 */
@CommandHandler(CreateAccountingActivityCommand)
export class CreateAccountingActivityHandler implements ICommandHandler<
  CreateAccountingActivityCommand,
  string
> {
  constructor(
    private readonly activities: AccountingActivityRepository,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  execute(command: CreateAccountingActivityCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: OPEN_GESTURE,
        subject: intentSubject("accounting-activity", command.name),
      },
      CREATED_ID_REPLAY,
      async (seal) => {
        const activity = AccountingActivity.open(this.ids.next(), command.name);
        await this.uow.run(async () => {
          await this.activities.save(activity, { staffId: command.staffId });
          await this.events.publishTraced(
            new AccountingActivityOpenedEvent(activity, this.clock.now()),
          );
          await seal(activity.id);
        });
        return activity.id;
      },
    );
  }
}
