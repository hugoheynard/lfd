import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { AdjustmentFourEyesSetEvent } from "../../domain/events/four-eyes.events.js";
import { AccountingSettingsLock } from "../../domain/ports/accounting-settings.lock.js";
import {
  AdjustmentFourEyesReader,
  AdjustmentFourEyesWriter,
} from "../../domain/ports/adjustment-four-eyes.store.js";
import { PointageHoldReader } from "../../domain/ports/pointage-hold.store.js";
import { holdIsOn } from "../../domain/services/pointage-hold.js";
import { ensureSomeReview, fourEyesIsOn } from "../../domain/services/review-safeguards.js";
import { SetAdjustmentFourEyesCommand } from "./set-adjustment-four-eyes.command.js";

/**
 * **Allumer ou éteindre la validation à quatre yeux**
 * (`le-pointage-et-les-rattrapages.md`) — un réglage d'une ligne.
 *
 * - **Éteindre** est refusé tant que le pointage ne retient pas la facture :
 *   les deux ne s'éteignent jamais ensemble (décidé par Hugo le 2026-12-14).
 *   Les deux réglages se lisent sous le même verrou que le geste du pointage.
 * - Les propositions qui attendent quand on éteint restent en attente et se
 *   valident comme avant : rien ne s'applique tout seul.
 * - Le même état ne s'écrit ni ne se trace ; une ligne absente vaut allumée.
 *
 * Le fait au journal porte l'avant et l'après, dans l'unité de l'écriture.
 *
 * @throws {ReviewSafeguardsBothOffError} éteindre alors que le pointage ne retient pas la facture.
 */
@CommandHandler(SetAdjustmentFourEyesCommand)
export class SetAdjustmentFourEyesHandler implements ICommandHandler<
  SetAdjustmentFourEyesCommand,
  void
> {
  constructor(
    private readonly reader: AdjustmentFourEyesReader,
    private readonly writer: AdjustmentFourEyesWriter,
    private readonly holds: PointageHoldReader,
    private readonly lock: AccountingSettingsLock,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetAdjustmentFourEyesCommand): Promise<void> {
    await this.uow.run(async () => {
      await this.lock.hold();
      const before = await this.reader.read();
      if (fourEyesIsOn(before) === command.enabled) {
        return;
      }
      if (!command.enabled) {
        const pointageHolds = holdIsOn(await this.holds.read());
        ensureSomeReview({ fourEyes: false, pointageHolds }, "four_eyes");
      }
      await this.writer.write({
        enabled: command.enabled,
        changedAt: this.clock.now(),
        changedByStaffId: command.staffUserId,
      });
      await this.events.publishTraced(
        new AdjustmentFourEyesSetEvent(before?.enabled ?? null, command.enabled),
      );
    });
  }
}
