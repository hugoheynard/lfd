import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { PointageHoldSetEvent } from "../../domain/events/pointage.events.js";
import { AccountingSettingsLock } from "../../domain/ports/accounting-settings.lock.js";
import { AdjustmentFourEyesReader } from "../../domain/ports/adjustment-four-eyes.store.js";
import { PointageHoldReader, PointageHoldWriter } from "../../domain/ports/pointage-hold.store.js";
import { ensureSomeReview, fourEyesIsOn } from "../../domain/services/review-safeguards.js";
import { SetPointageHoldCommand } from "./set-pointage-hold.command.js";

/**
 * **Allumer ou éteindre le blocage par le pointage**
 * (`le-pointage-et-les-rattrapages.md`) — un réglage sans transition, donc
 * une écriture directe (CLAUDE.md, § 3.1).
 *
 * - **Allumer** retient tout bon soldé et pas pointé, quelle que soit sa date
 *   (décidé par Hugo le 2026-11-30) ; l'instant de l'allumage est gardé et
 *   servi (`enabledFrom`), il ne borne rien.
 * - **Éteindre** garde l'instant du dernier allumage : plus rien n'est retenu,
 *   et la facture de 23h55 part comme sans pointage.
 * - **Éteindre** est refusé tant que la validation à quatre yeux est
 *   éteinte : les deux ne s'éteignent jamais ensemble (décidé par Hugo le
 *   2026-12-14), et se lisent sous le même verrou que son geste.
 * - Le même état ne s'écrit ni ne se trace.
 *
 * Le fait au journal porte l'avant et l'après, dans l'unité de l'écriture.
 *
 * @throws {ReviewSafeguardsBothOffError} éteindre alors que la validation à quatre yeux l'est.
 */
@CommandHandler(SetPointageHoldCommand)
export class SetPointageHoldHandler implements ICommandHandler<SetPointageHoldCommand, void> {
  constructor(
    private readonly reader: PointageHoldReader,
    private readonly writer: PointageHoldWriter,
    private readonly fourEyes: AdjustmentFourEyesReader,
    private readonly lock: AccountingSettingsLock,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetPointageHoldCommand): Promise<void> {
    await this.uow.run(async () => {
      await this.lock.hold();
      const before = await this.reader.read();
      if (before !== null && before.holds === command.holds) {
        return;
      }
      if (!command.holds) {
        const fourEyes = fourEyesIsOn(await this.fourEyes.read());
        ensureSomeReview({ fourEyes, pointageHolds: false }, "pointage_hold");
      }
      const at = this.clock.now();
      const enabledFrom = command.holds || before === null ? at : before.enabledFrom;
      await this.writer.write({
        holds: command.holds,
        enabledFrom,
        updatedAt: at,
        updatedByStaffId: command.staffUserId,
      });
      await this.events.publishTraced(
        new PointageHoldSetEvent(before?.holds ?? null, command.holds, enabledFrom),
      );
    });
  }
}
