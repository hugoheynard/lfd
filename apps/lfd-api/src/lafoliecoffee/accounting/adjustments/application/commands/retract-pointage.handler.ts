import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { OrderRowsLock } from "../../../domain/ports/order-rows-lock.js";
import { LivePointageNotFoundError } from "../../domain/errors/pointage-errors.js";
import { PointageRetractedEvent } from "../../domain/events/pointage.events.js";
import { OrderPointageRepository } from "../../domain/ports/order-pointage.repository.js";
import { RetractPointageCommand } from "./retract-pointage.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
export const RETRACT_POINTAGE_GESTURE = "accounting.adjustments.retract-pointage";

/**
 * **Dépointer un bon** (`plan-pointage-avant-facture.md`, § 27, P2). Sous le
 * verrou de la ligne `orders` — celui de l'émission et du pointage —, le
 * pointage vivant se retire, avec son auteur et son fait au journal. Une
 * facture qui relit le bon après lui le trouve « à pointer », et se retient.
 *
 * Une fois par intention : un double clic ne retire rien de plus.
 *
 * @throws {LivePointageNotFoundError} le bon n'a aucun pointage vivant.
 */
@CommandHandler(RetractPointageCommand)
export class RetractPointageHandler implements ICommandHandler<RetractPointageCommand, void> {
  constructor(
    private readonly pointages: OrderPointageRepository,
    private readonly rows: OrderRowsLock,
    private readonly events: DomainEventPublisher,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: RetractPointageCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: RETRACT_POINTAGE_GESTURE,
        subject: intentSubject(command.orderId),
      },
      NOTHING_TO_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          await this.rows.lockAll([command.orderId]);
          const [live] = await this.pointages.liveOf([command.orderId]);
          if (live === undefined) {
            throw new LivePointageNotFoundError(command.orderId);
          }
          live.retractBy(command.staffUserId, this.clock.now());
          await this.pointages.saveRetraction(live);
          await this.events.publishTraced(
            new PointageRetractedEvent(live.orderId, live.orderReference, "staff"),
          );
          await seal();
        }),
    );
  }
}
