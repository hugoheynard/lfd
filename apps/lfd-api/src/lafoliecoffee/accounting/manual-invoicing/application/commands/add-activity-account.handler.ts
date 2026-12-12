import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { ManualInvoiceActivityNotFoundError } from "../../domain/errors/manual-invoice-issuance-errors.js";
import { ActivityAccountAddedEvent } from "../../domain/events/accounting-activity.events.js";
import { AccountingActivityRepository } from "../../domain/ports/accounting-activity.repository.js";
import { AddActivityAccountCommand } from "./add-activity-account.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const ADD_ACCOUNT_GESTURE = "accounting.activity.add-account";

/**
 * **Ajoute une version du compte de produit d'un taux** (Finance,
 * `plan-facture-libre.md`, § 2.8). Elle prend effet au jour saisi, au plus
 * tôt aujourd'hui à l'heure de Paris : une version antidatée changerait un
 * mois déjà exporté. Une seconde version du même taux le même jour est
 * refusée. La version et son fait au journal partent dans une transaction.
 *
 * @throws {ManualInvoiceActivityNotFoundError}
 * @throws {ActivityAccountBackdatedError}
 * @throws {ActivityAccountAlreadyDatedError}
 * @throws {InvalidManualInvoicingReferenceError} taux, compte ou jour mal formé.
 */
@CommandHandler(AddActivityAccountCommand)
export class AddActivityAccountHandler implements ICommandHandler<AddActivityAccountCommand, void> {
  constructor(
    private readonly activities: AccountingActivityRepository,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: AddActivityAccountCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: ADD_ACCOUNT_GESTURE,
        subject: intentSubject("accounting-activity-account", command.activityId, command.payload),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.add(command, seal),
    );
  }

  private async add(command: AddActivityAccountCommand, seal: () => Promise<void>): Promise<void> {
    const at = this.clock.now();
    await this.uow.run(async () => {
      const activity = await this.activities.load(command.activityId);
      if (activity === null) {
        throw new ManualInvoiceActivityNotFoundError(command.activityId);
      }
      activity.scheduleAccount(command.payload, instantToLocal(at).day);
      await this.activities.save(activity, { staffId: command.staffId });
      const [added] = activity.added;
      if (added !== undefined) {
        await this.events.publishTraced(new ActivityAccountAddedEvent(activity, added, at));
      }
      await seal();
    });
  }
}
